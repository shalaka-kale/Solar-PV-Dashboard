from datetime import datetime, timezone
import os
import time

from flask import Flask, jsonify, request
from flask_cors import CORS
import requests


app = Flask(__name__)
CORS(app)

CITY = os.getenv("PV_CITY", "Ulm")
LATITUDE = float(os.getenv("PV_LATITUDE", "48.4011"))
LONGITUDE = float(os.getenv("PV_LONGITUDE", "9.9876"))
TIMEZONE_NAME = os.getenv("PV_TIMEZONE", "Europe/Berlin")
ENERGY_CHARTS_COUNTRY = os.getenv("ENERGY_CHARTS_COUNTRY", "de")

PV_CAPACITY_WATTS = 6200
PV_PERFORMANCE_RATIO = 0.86
HOUSE_BASE_LOAD_WATTS = 650

BATTERY_CAPACITY_KWH = 10.0
BATTERY_MAX_POWER_WATTS = 3000
BATTERY_ROUNDTRIP_EFFICIENCY = 0.93

EV_BATTERY_CAPACITY_KWH = 58.0
EV_CHARGER_POWER_WATTS = 3700

HEAT_PUMP_POWER_WATTS = 1200
HEAT_PUMP_TARGET_C = 20.5
HEAT_PUMP_FLOOR_C = 19.0

WASHING_MACHINE_POWER_WATTS = 320
WASHING_CYCLE_DURATION_SECONDS = 3600

LOW_PRICE_EUR_PER_KWH = 0.08
HIGH_PRICE_EUR_PER_KWH = 0.18

HTTP = requests.Session()
CACHE = {}

HEMS_MODES = {
    "self_consumption": {
        "label": "Self consumption",
        "description": "Use local PV first, charge the battery with surplus, then export.",
    },
    "price_aware": {
        "label": "Price aware",
        "description": "Run flexible loads and grid-charge storage when market prices are low.",
    },
    "grid_support": {
        "label": "Grid support",
        "description": "Shift flexible demand into greener German grid periods.",
    },
}

der_state = {
    "hems_mode": "self_consumption",
    "battery_soc": 58.0,
    "battery_power_watts": 0.0,
    "ev_connected": True,
    "ev_running": False,
    "ev_soc": 42.0,
    "ev_target_soc": 80.0,
    "heat_pump_enabled": False,
    "heat_pump_boost_until": 0.0,
    "home_temperature_c": 19.6,
    "washing_running": False,
    "washing_start_time": None,
    "washing_remaining_time": 0.0,
    "last_update": time.time(),
}


def clamp(value, low, high):
    return max(low, min(high, value))


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def fetch_json(url, params=None):
    response = HTTP.get(url, params=params, timeout=8)
    response.raise_for_status()
    return response.json()


def cached_value(key, ttl_seconds, loader, fallback):
    now = time.time()
    cached = CACHE.get(key)

    if cached and now - cached["stored_at"] < ttl_seconds:
        return cached["value"]

    try:
        value = loader()
        CACHE[key] = {"stored_at": now, "value": value}
        return value
    except Exception as exc:
        if cached:
            stale = dict(cached["value"])
            stale["stale"] = True
            stale["error"] = str(exc)
            return stale
        value = fallback(str(exc))
        CACHE[key] = {"stored_at": now, "value": value}
        return value


def get_weather():
    def loader():
        data = fetch_json(
            "https://api.open-meteo.com/v1/forecast",
            {
                "latitude": LATITUDE,
                "longitude": LONGITUDE,
                "current": "temperature_2m,cloud_cover,shortwave_radiation,wind_speed_10m,is_day",
                "timezone": TIMEZONE_NAME,
            },
        )
        current = data.get("current", {})
        return {
            "source": "Open-Meteo current weather",
            "live": True,
            "city": CITY,
            "timestamp": current.get("time") or now_iso(),
            "cloud": float(current.get("cloud_cover", 0)),
            "temperature": float(current.get("temperature_2m", 20)),
            "irradiance_w_m2": max(0.0, float(current.get("shortwave_radiation", 0))),
            "wind_speed_kmh": float(current.get("wind_speed_10m", 0)),
            "is_day": bool(current.get("is_day", 1)),
        }

    def fallback(error):
        hour = datetime.now().hour
        daylight_factor = clamp((12 - abs(hour - 13)) / 7, 0, 1)
        return {
            "source": "local fallback weather model",
            "live": False,
            "error": error,
            "city": CITY,
            "timestamp": now_iso(),
            "cloud": 55.0,
            "temperature": 18.0,
            "irradiance_w_m2": 620.0 * daylight_factor,
            "wind_speed_kmh": 12.0,
            "is_day": daylight_factor > 0,
        }

    return cached_value("weather", 60, loader, fallback)


def estimate_pv_output(weather):
    irradiance = weather["irradiance_w_m2"]
    temp = weather["temperature"]
    temperature_derate = clamp(1 - max(temp - 25, 0) * 0.004, 0.78, 1.04)
    night_factor = 1 if weather.get("is_day", True) else 0
    power = PV_CAPACITY_WATTS * (irradiance / 1000) * PV_PERFORMANCE_RATIO * temperature_derate
    return round(clamp(power * night_factor, 0, PV_CAPACITY_WATTS), 1)


def get_energy_feed():
    def loader():
        data = fetch_json(
            "https://api.energy-charts.info/public_power",
            {"country": ENERGY_CHARTS_COUNTRY},
        )
        timestamps = data.get("unix_seconds", [])
        production_types = {
            item.get("name"): item.get("data", [])
            for item in data.get("production_types", [])
        }

        if not timestamps:
            raise ValueError("Energy-Charts returned no timestamps")

        now_ts = time.time()
        candidates = [idx for idx, ts in enumerate(timestamps) if ts <= now_ts]
        if not candidates:
            candidates = list(range(len(timestamps)))

        def value_at(name, idx):
            values = production_types.get(name, [])
            if idx >= len(values) or values[idx] is None:
                return None
            return float(values[idx])

        idx = candidates[-1]
        for candidate in reversed(candidates):
            if value_at("Load", candidate) is not None:
                idx = candidate
                break

        def value(name, default=0.0):
            selected = value_at(name, idx)
            return default if selected is None else selected

        solar_mw = value("Solar")
        wind_mw = value("Wind offshore") + value("Wind onshore")
        hydro_mw = value("Hydro Run-of-River") + value("Hydro water reservoir")
        biomass_mw = value("Biomass")

        return {
            "source": "Fraunhofer Energy-Charts public_power",
            "live": True,
            "country": ENERGY_CHARTS_COUNTRY,
            "timestamp": datetime.fromtimestamp(timestamps[idx], timezone.utc).isoformat(),
            "solar_mw": round(solar_mw, 1),
            "wind_mw": round(wind_mw, 1),
            "hydro_mw": round(hydro_mw, 1),
            "biomass_mw": round(biomass_mw, 1),
            "load_mw": round(value("Load"), 1),
            "residual_load_mw": round(value("Residual load"), 1),
            "cross_border_mw": round(value("Cross border electricity trading"), 1),
            "renewable_share_load_percent": round(value("Renewable share of load"), 1),
            "renewable_share_generation_percent": round(value("Renewable share of generation"), 1),
        }

    def fallback(error):
        return {
            "source": "local fallback grid model",
            "live": False,
            "error": error,
            "country": ENERGY_CHARTS_COUNTRY,
            "timestamp": now_iso(),
            "solar_mw": 18000.0,
            "wind_mw": 13000.0,
            "hydro_mw": 2200.0,
            "biomass_mw": 3900.0,
            "load_mw": 52000.0,
            "residual_load_mw": 33000.0,
            "cross_border_mw": 0.0,
            "renewable_share_load_percent": 52.0,
            "renewable_share_generation_percent": 58.0,
        }

    return cached_value("energy_feed", 300, loader, fallback)


def get_electricity_price():
    def loader():
        data = fetch_json("https://api.awattar.de/v1/marketdata")
        current_utc = datetime.now(timezone.utc)

        for entry in data.get("data", []):
            start = datetime.fromtimestamp(entry["start_timestamp"] / 1000, timezone.utc)
            end = datetime.fromtimestamp(entry["end_timestamp"] / 1000, timezone.utc)
            if start <= current_utc < end:
                return {
                    "source": "AWATTAR marketdata",
                    "live": True,
                    "timestamp": start.isoformat(),
                    "tariff_eur_per_kwh": round(float(entry["marketprice"]) / 1000, 4),
                }

        raise ValueError("No active AWATTAR price window")

    def fallback(error):
        return {
            "source": "local fallback price model",
            "live": False,
            "error": error,
            "timestamp": now_iso(),
            "tariff_eur_per_kwh": 0.12,
        }

    return cached_value("price", 300, loader, fallback)


def update_washing_machine(now):
    if not der_state["washing_running"]:
        der_state["washing_remaining_time"] = 0.0
        return

    elapsed = now - der_state["washing_start_time"]
    remaining = max(0.0, WASHING_CYCLE_DURATION_SECONDS - elapsed)
    der_state["washing_remaining_time"] = remaining

    if remaining <= 0:
        der_state["washing_running"] = False
        der_state["washing_start_time"] = None


def run_hems_controller(pv_power_watts, tariff_eur_per_kwh, energy_feed, weather):
    now = time.time()
    elapsed_seconds = clamp(now - der_state["last_update"], 0, 300)
    elapsed_hours = elapsed_seconds / 3600
    der_state["last_update"] = now

    update_washing_machine(now)

    mode = der_state["hems_mode"]
    renewable_share = energy_feed.get("renewable_share_load_percent", 0) or 0
    low_price = tariff_eur_per_kwh <= LOW_PRICE_EUR_PER_KWH
    high_price = tariff_eur_per_kwh >= HIGH_PRICE_EUR_PER_KWH
    green_grid = renewable_share >= 55
    very_green_grid = renewable_share >= 65

    washing_power = WASHING_MACHINE_POWER_WATTS if der_state["washing_running"] else 0
    fixed_load = HOUSE_BASE_LOAD_WATTS + washing_power
    pre_flex_surplus = pv_power_watts - fixed_load

    ev_should_run = False
    if der_state["ev_connected"] and der_state["ev_soc"] < der_state["ev_target_soc"]:
        if mode == "self_consumption":
            ev_should_run = pre_flex_surplus >= EV_CHARGER_POWER_WATTS * 0.55
        elif mode == "price_aware":
            ev_should_run = low_price or pre_flex_surplus >= EV_CHARGER_POWER_WATTS * 0.45
        else:
            ev_should_run = very_green_grid or pre_flex_surplus >= EV_CHARGER_POWER_WATTS * 0.45

    if high_price and pre_flex_surplus < EV_CHARGER_POWER_WATTS and mode != "grid_support":
        ev_should_run = False

    boost_active = der_state["heat_pump_boost_until"] > now
    indoor_temp = der_state["home_temperature_c"]
    needs_heat = indoor_temp < HEAT_PUMP_FLOOR_C
    can_preheat = indoor_temp < HEAT_PUMP_TARGET_C + 0.4

    if boost_active:
        heat_pump_should_run = True
    elif mode == "self_consumption":
        heat_pump_should_run = needs_heat or (
            can_preheat and pre_flex_surplus >= HEAT_PUMP_POWER_WATTS
        )
    elif mode == "price_aware":
        heat_pump_should_run = needs_heat or (can_preheat and low_price)
    else:
        heat_pump_should_run = needs_heat or (can_preheat and green_grid)

    ev_power = EV_CHARGER_POWER_WATTS if ev_should_run else 0
    heat_pump_power = HEAT_PUMP_POWER_WATTS if heat_pump_should_run else 0
    site_load = fixed_load + ev_power + heat_pump_power
    net_before_battery = pv_power_watts - site_load

    battery_reserve = 30 if mode == "grid_support" else 18
    battery_power = 0.0

    if net_before_battery > 75 and der_state["battery_soc"] < 98:
        battery_power = -min(net_before_battery, BATTERY_MAX_POWER_WATTS)
    elif mode == "price_aware" and low_price and der_state["battery_soc"] < 75:
        battery_power = -min(1500, BATTERY_MAX_POWER_WATTS)
    elif net_before_battery < -75 and der_state["battery_soc"] > battery_reserve:
        should_discharge = mode == "self_consumption" or high_price or (
            mode == "grid_support" and not green_grid
        )
        if should_discharge:
            battery_power = min(-net_before_battery, BATTERY_MAX_POWER_WATTS)

    if battery_power < 0:
        charged_kwh = (-battery_power * elapsed_hours * BATTERY_ROUNDTRIP_EFFICIENCY) / 1000
        der_state["battery_soc"] += (charged_kwh / BATTERY_CAPACITY_KWH) * 100
    elif battery_power > 0:
        discharged_kwh = (battery_power * elapsed_hours) / (1000 * BATTERY_ROUNDTRIP_EFFICIENCY)
        der_state["battery_soc"] -= (discharged_kwh / BATTERY_CAPACITY_KWH) * 100

    der_state["battery_soc"] = clamp(der_state["battery_soc"], 5, 100)
    der_state["battery_power_watts"] = round(battery_power, 1)

    der_state["ev_running"] = ev_should_run
    if ev_power > 0:
        added_kwh = (ev_power * elapsed_hours) / 1000
        der_state["ev_soc"] += (added_kwh / EV_BATTERY_CAPACITY_KWH) * 100
        der_state["ev_soc"] = clamp(der_state["ev_soc"], 0, der_state["ev_target_soc"])
        if der_state["ev_soc"] >= der_state["ev_target_soc"]:
            der_state["ev_running"] = False
            site_load -= ev_power
            ev_power = 0

    der_state["heat_pump_enabled"] = heat_pump_should_run
    outdoor_temp = weather.get("temperature", 18)
    if heat_pump_power > 0:
        der_state["home_temperature_c"] += 1.1 * elapsed_hours
    else:
        drift_factor = min(0.08 * elapsed_hours, 0.04)
        der_state["home_temperature_c"] += (outdoor_temp - der_state["home_temperature_c"]) * drift_factor
    der_state["home_temperature_c"] = round(clamp(der_state["home_temperature_c"], 15, 24), 2)

    net_after_battery = net_before_battery + battery_power
    grid_export_watts = max(net_after_battery, 0)
    grid_import_watts = max(-net_after_battery, 0)

    actions = []
    if battery_power < -50:
        source = "PV surplus" if net_before_battery > 0 else "low market price"
        actions.append(f"Charging the home battery from {source}.")
    elif battery_power > 50:
        actions.append("Discharging the home battery to reduce grid import.")
    else:
        actions.append("Holding the battery steady.")

    if der_state["ev_running"]:
        actions.append("EV charger is enabled by the HEMS.")
    elif der_state["ev_connected"] and der_state["ev_soc"] < der_state["ev_target_soc"]:
        actions.append("EV charger is paused until surplus, low price, or greener grid conditions improve.")
    else:
        actions.append("EV target is met or the vehicle is unplugged.")

    if der_state["heat_pump_enabled"]:
        actions.append("Heat pump is running to maintain comfort or absorb favorable energy.")
    else:
        actions.append("Heat pump is idle inside the comfort band.")

    return {
        "mode": mode,
        "mode_label": HEMS_MODES[mode]["label"],
        "actions": actions,
        "site_load_watts": round(site_load, 1),
        "home_load_watts": HOUSE_BASE_LOAD_WATTS,
        "ev_power_watts": ev_power,
        "heat_pump_power_watts": heat_pump_power,
        "washing_power_watts": washing_power,
        "grid_export_watts": round(grid_export_watts, 1),
        "grid_import_watts": round(grid_import_watts, 1),
        "grid_feed_watts": round(grid_export_watts - grid_import_watts, 1),
    }


def build_ders(pv_power_watts, control):
    battery_power = der_state["battery_power_watts"]
    battery_status = "Idle"
    if battery_power < -50:
        battery_status = "Charging"
    elif battery_power > 50:
        battery_status = "Discharging"

    return [
        {
            "id": "pv",
            "name": "Rooftop PV",
            "type": "generation",
            "status": "Live irradiance model",
            "power_watts": pv_power_watts,
            "capacity_watts": PV_CAPACITY_WATTS,
        },
        {
            "id": "battery",
            "name": "Home battery",
            "type": "storage",
            "status": battery_status,
            "power_watts": battery_power,
            "capacity_kwh": BATTERY_CAPACITY_KWH,
            "state_of_charge": round(der_state["battery_soc"], 1),
        },
        {
            "id": "ev_charger",
            "name": "EV charger",
            "type": "flexible_load",
            "status": "Charging" if der_state["ev_running"] else "Paused",
            "power_watts": control["ev_power_watts"],
            "capacity_kwh": EV_BATTERY_CAPACITY_KWH,
            "state_of_charge": round(der_state["ev_soc"], 1),
            "target_soc": der_state["ev_target_soc"],
            "connected": der_state["ev_connected"],
        },
        {
            "id": "heat_pump",
            "name": "Heat pump",
            "type": "thermal_load",
            "status": "Running" if der_state["heat_pump_enabled"] else "Idle",
            "power_watts": control["heat_pump_power_watts"],
            "temperature_c": der_state["home_temperature_c"],
            "target_temperature_c": HEAT_PUMP_TARGET_C,
            "boost_active": der_state["heat_pump_boost_until"] > time.time(),
        },
        {
            "id": "washing_machine",
            "name": "Washing machine",
            "type": "shiftable_load",
            "status": "Running" if der_state["washing_running"] else "Ready",
            "power_watts": control["washing_power_watts"],
            "remaining_time": round(der_state["washing_remaining_time"], 0),
            "running": der_state["washing_running"],
        },
    ]


def build_snapshot():
    weather = get_weather()
    energy_feed = get_energy_feed()
    price = get_electricity_price()
    pv_power = estimate_pv_output(weather)
    tariff = price["tariff_eur_per_kwh"]
    control = run_hems_controller(pv_power, tariff, energy_feed, weather)
    ders = build_ders(pv_power, control)
    hourly_value = round((control["grid_feed_watts"] / 1000) * tariff, 4)
    can_run_machine = (
        pv_power - control["home_load_watts"] > WASHING_MACHINE_POWER_WATTS
        or tariff <= LOW_PRICE_EUR_PER_KWH
        or energy_feed.get("renewable_share_load_percent", 0) >= 55
    )

    return {
        "city": CITY,
        "timestamp": now_iso(),
        "cloud": round(weather["cloud"], 1),
        "temperature": round(weather["temperature"], 1),
        "irradiance_w_m2": round(weather["irradiance_w_m2"], 1),
        "wind_speed_kmh": round(weather["wind_speed_kmh"], 1),
        "pv_power_watts": pv_power,
        "pv_capacity_watts": PV_CAPACITY_WATTS,
        "home_load_watts": control["home_load_watts"],
        "site_load_watts": control["site_load_watts"],
        "grid_feed_watts": control["grid_feed_watts"],
        "grid_import_watts": control["grid_import_watts"],
        "grid_export_watts": control["grid_export_watts"],
        "tariff_eur_per_kwh": tariff,
        "hourly_earnings_eur": hourly_value,
        "feed_in_active": control["grid_feed_watts"] > 0,
        "machine_running": der_state["washing_running"],
        "machine_remaining_time": der_state["washing_remaining_time"],
        "machine_pv_usage_watts": min(WASHING_MACHINE_POWER_WATTS, pv_power)
        if der_state["washing_running"]
        else 0,
        "machine_grid_usage_watts": max(WASHING_MACHINE_POWER_WATTS - pv_power, 0)
        if der_state["washing_running"]
        else 0,
        "can_run_machine": can_run_machine,
        "machine_power": WASHING_MACHINE_POWER_WATTS,
        "battery_soc_percent": round(der_state["battery_soc"], 1),
        "battery_power_watts": der_state["battery_power_watts"],
        "ev_soc_percent": round(der_state["ev_soc"], 1),
        "ev_connected": der_state["ev_connected"],
        "heat_pump_enabled": der_state["heat_pump_enabled"],
        "home_temperature_c": der_state["home_temperature_c"],
        "ders": ders,
        "energy_feed": energy_feed,
        "hems_mode": control["mode"],
        "hems_mode_label": control["mode_label"],
        "hems_modes": [
            {"id": mode_id, **metadata}
            for mode_id, metadata in HEMS_MODES.items()
        ],
        "hems_actions": control["actions"],
        "data_sources": {
            "weather": weather,
            "energy_feed": energy_feed,
            "price": price,
        },
        "open_hems": {
            "controller": "local open HEMS-style rule engine",
            "cycle_seconds": 5,
            "openems_channel_endpoint": "/openems/channels",
            "home_assistant_ready": True,
        },
    }


@app.route("/data")
def data():
    return jsonify(build_snapshot())


@app.route("/hems/mode", methods=["POST"])
def set_hems_mode():
    payload = request.get_json(silent=True) or {}
    mode = payload.get("mode")

    if mode not in HEMS_MODES:
        return jsonify({"error": "Unsupported HEMS mode", "modes": list(HEMS_MODES.keys())}), 400

    der_state["hems_mode"] = mode
    return jsonify({"status": "ok", "mode": mode, "label": HEMS_MODES[mode]["label"]})


@app.route("/ders/<der_id>/toggle", methods=["POST"])
def toggle_der(der_id):
    payload = request.get_json(silent=True) or {}
    action = payload.get("action", "toggle")
    now = time.time()

    if der_id == "washing_machine":
        should_start = action == "start" or (
            action == "toggle" and not der_state["washing_running"]
        )
        should_stop = action == "stop" or (
            action == "toggle" and der_state["washing_running"]
        )

        if should_start:
            der_state["washing_running"] = True
            der_state["washing_start_time"] = now
            der_state["washing_remaining_time"] = WASHING_CYCLE_DURATION_SECONDS
            return jsonify({"status": "started", "duration": WASHING_CYCLE_DURATION_SECONDS})
        if should_stop:
            der_state["washing_running"] = False
            der_state["washing_start_time"] = None
            der_state["washing_remaining_time"] = 0
            return jsonify({"status": "stopped"})

    if der_id == "ev_charger":
        if action == "connect":
            der_state["ev_connected"] = True
        elif action == "disconnect":
            der_state["ev_connected"] = False
            der_state["ev_running"] = False
        else:
            der_state["ev_connected"] = not der_state["ev_connected"]
            if not der_state["ev_connected"]:
                der_state["ev_running"] = False
        return jsonify({"status": "ok", "connected": der_state["ev_connected"]})

    if der_id == "heat_pump":
        if action in ("boost", "toggle") and der_state["heat_pump_boost_until"] <= now:
            der_state["heat_pump_boost_until"] = now + 30 * 60
            return jsonify({"status": "boosting", "boost_minutes": 30})
        der_state["heat_pump_boost_until"] = 0
        return jsonify({"status": "auto"})

    return jsonify({"error": "Unknown DER"}), 404


@app.route("/machine/toggle", methods=["POST"])
def toggle_machine():
    return toggle_der("washing_machine")


@app.route("/openems/channels")
def openems_channels():
    snapshot = build_snapshot()
    return jsonify(
        {
            "edge_id": "solar-pv-dashboard",
            "timestamp": snapshot["timestamp"],
            "channels": {
                "_sum/ProductionActivePower": snapshot["pv_power_watts"],
                "_sum/ConsumptionActivePower": snapshot["site_load_watts"],
                "_sum/GridActivePower": -snapshot["grid_feed_watts"],
                "ess0/Soc": snapshot["battery_soc_percent"],
                "ess0/ActivePower": snapshot["battery_power_watts"],
                "evcs0/ActivePower": snapshot["ders"][2]["power_watts"],
                "heatpump0/ActivePower": snapshot["ders"][3]["power_watts"],
                "ctrlHem0/Mode": snapshot["hems_mode"],
            },
        }
    )


if __name__ == "__main__":
    app.run(debug=True)
