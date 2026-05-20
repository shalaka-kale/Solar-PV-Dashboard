from flask import Flask, jsonify, request
from flask_cors import CORS
import requests
from datetime import datetime, timedelta
import time

app = Flask(__name__)
CORS(app)

API_KEY = "1c667ed0c6899af697461bc19f2880b7"
CITY = "Ulm"

# Washing machine simulation
WASHING_MACHINE_POWER = 320  # Watts
WASHING_CYCLE_DURATION = 3600  # 1 hour in seconds (can simulate 60 seconds for testing)
machine_state = {
    "running": False,
    "start_time": None,
    "remaining_time": 0
}

def get_weather():
    url = f"https://api.openweathermap.org/data/2.5/weather?q={CITY}&appid={API_KEY}&units=metric"

    data = requests.get(url).json()

    cloud = data["clouds"]["all"]
    temp = data["main"]["temp"]

    return cloud, temp

def estimate_pv_output(cloud, temp):

    irradiance = 1000 * (1 - cloud / 100)

    efficiency_loss = 1 - ((temp - 25) * 0.005)
    efficiency_loss = max(0.7, min(1.0, efficiency_loss))

    panel_area = 10
    efficiency = 0.2

    power = irradiance * panel_area * efficiency * efficiency_loss

    return round(power, 2)

def get_electricity_price():
    url = "https://api.awattar.de/v1/marketdata"
    data = requests.get(url).json()

    now = datetime.utcnow()

    # find current hour price
    for entry in data["data"]:
        start = datetime.utcfromtimestamp(entry["start_timestamp"] / 1000)
        end = datetime.utcfromtimestamp(entry["end_timestamp"] / 1000)

        if start <= now < end:
            price_eur_mwh = entry["marketprice"]
            price_eur_kwh = price_eur_mwh / 1000
            return round(price_eur_kwh, 4)

    return None

@app.route("/data")
def data():

    cloud, temp = get_weather()
    power = estimate_pv_output(cloud, temp)

    # Update washing machine state
    if machine_state["running"]:
        elapsed = time.time() - machine_state["start_time"]
        remaining = max(0, WASHING_CYCLE_DURATION - elapsed)
        machine_state["remaining_time"] = remaining
        
        if remaining <= 0:
            machine_state["running"] = False
            machine_state["start_time"] = None
    
    # Calculate power distribution
    machine_consumption = WASHING_MACHINE_POWER if machine_state["running"] else 0
    machine_pv_watts = min(WASHING_MACHINE_POWER, power) if machine_state["running"] else 0
    machine_grid_watts = max(machine_consumption - power, 0) if machine_state["running"] else 0
    grid_feed_watts = power - machine_consumption

    tariff = get_electricity_price()
    earnings = round(grid_feed_watts / 1000 * tariff, 4) if tariff is not None else None

    return jsonify({
        "cloud": cloud,
        "temperature": temp,
        "pv_power_watts": power,
        "grid_feed_watts": grid_feed_watts,
        "tariff_eur_per_kwh": tariff,
        "hourly_earnings_eur": earnings,
        "feed_in_active": grid_feed_watts > 0,
        "machine_running": machine_state["running"],
        "machine_remaining_time": machine_state["remaining_time"],
        "machine_pv_usage_watts": machine_pv_watts,
        "machine_grid_usage_watts": machine_grid_watts,
        "can_run_machine": True,
        "machine_power": WASHING_MACHINE_POWER
    })

@app.route("/machine/toggle", methods=["POST"])
def toggle_machine():
    action = request.json.get("action", "toggle")
    
    if action == "start" or (action == "toggle" and not machine_state["running"]):
        machine_state["running"] = True
        machine_state["start_time"] = time.time()
        machine_state["remaining_time"] = WASHING_CYCLE_DURATION
        return jsonify({"status": "started", "duration": WASHING_CYCLE_DURATION})
    elif action == "stop" or (action == "toggle" and machine_state["running"]):
        machine_state["running"] = False
        machine_state["start_time"] = None
        machine_state["remaining_time"] = 0
        return jsonify({"status": "stopped"})
    
    return jsonify({"status": "no_change"})

if __name__ == "__main__":
    app.run(debug=True)
