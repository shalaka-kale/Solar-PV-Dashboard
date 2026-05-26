import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Battery,
  Car,
  Cloud,
  Euro,
  Gauge,
  PlugZap,
  Power,
  Settings,
  Sun,
  Thermometer,
  TrendingUp,
  WashingMachine,
  Zap,
} from "lucide-react";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:5000";

type HemsMode = {
  id: string;
  label: string;
  description: string;
};

type Der = {
  id: string;
  name: string;
  type: string;
  status: string;
  power_watts: number;
  capacity_watts?: number;
  capacity_kwh?: number;
  state_of_charge?: number;
  target_soc?: number;
  connected?: boolean;
  running?: boolean;
  remaining_time?: number;
  temperature_c?: number;
  target_temperature_c?: number;
  boost_active?: boolean;
};

type EnergyFeed = {
  source: string;
  live: boolean;
  timestamp: string;
  solar_mw: number;
  wind_mw: number;
  hydro_mw: number;
  biomass_mw: number;
  load_mw: number;
  residual_load_mw: number;
  cross_border_mw: number;
  renewable_share_load_percent: number;
  renewable_share_generation_percent: number;
};

type PVData = {
  city: string;
  timestamp: string;
  cloud: number;
  temperature: number;
  irradiance_w_m2: number;
  wind_speed_kmh: number;
  pv_power_watts: number;
  pv_capacity_watts: number;
  home_load_watts: number;
  site_load_watts: number;
  grid_feed_watts: number;
  grid_import_watts: number;
  grid_export_watts: number;
  tariff_eur_per_kwh: number;
  hourly_earnings_eur: number;
  battery_soc_percent: number;
  battery_power_watts: number;
  ev_soc_percent: number;
  ev_connected: boolean;
  heat_pump_enabled: boolean;
  home_temperature_c: number;
  machine_running: boolean;
  machine_remaining_time: number;
  can_run_machine: boolean;
  ders: Der[];
  energy_feed: EnergyFeed;
  hems_mode: string;
  hems_mode_label: string;
  hems_modes: HemsMode[];
  hems_actions: string[];
};

const derIcons: Record<string, typeof Zap> = {
  pv: Sun,
  battery: Battery,
  ev_charger: Car,
  heat_pump: Thermometer,
  washing_machine: WashingMachine,
};

function formatPower(watts: number) {
  const abs = Math.abs(watts);
  if (abs >= 1000) {
    return `${(watts / 1000).toFixed(1)} kW`;
  }
  return `${Math.round(watts)} W`;
}

function formatMw(mw: number) {
  if (Math.abs(mw) >= 1000) {
    return `${(mw / 1000).toFixed(1)} GW`;
  }
  return `${Math.round(mw)} MW`;
}

function formatDuration(seconds = 0) {
  const safeSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const rest = safeSeconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

function sourceState(live: boolean) {
  return live ? "Live" : "Fallback";
}

export default function App() {
  const [data, setData] = useState<PVData | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  async function fetchData() {
    try {
      const response = await fetch(`${API_BASE}/data`);
      const json = await response.json();
      setData(json);
    } catch (error) {
      console.error(error);
    }
  }

  async function postAction(path: string, body: object, actionId: string) {
    setBusyAction(actionId);
    try {
      await fetch(`${API_BASE}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      await fetchData();
    } catch (error) {
      console.error(error);
    } finally {
      setBusyAction(null);
    }
  }

  useEffect(() => {
    const initialFetch = window.setTimeout(fetchData, 0);
    const interval = setInterval(fetchData, 5000);
    return () => {
      window.clearTimeout(initialFetch);
      clearInterval(interval);
    };
  }, []);

  const dersById = useMemo(() => {
    return Object.fromEntries((data?.ders ?? []).map((der) => [der.id, der]));
  }, [data]);

  const pvRatio = data ? Math.min((data.pv_power_watts / data.pv_capacity_watts) * 100, 100) : 0;
  const gridDirection = data && data.grid_feed_watts >= 0 ? "Export" : "Import";
  const gridPower = data ? Math.abs(data.grid_feed_watts) : 0;
  const netValueLabel = data && data.hourly_earnings_eur >= 0 ? "Earning" : "Cost";
  const activeMode = data?.hems_modes.find((mode) => mode.id === data.hems_mode);

  return (
    <main className="min-h-screen bg-[#f5f7fb] text-slate-950">
      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-5 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 font-medium text-emerald-700">
                {data ? sourceState(data.energy_feed.live) : "Connecting"}
              </span>
              <span>{data?.city ?? "Ulm"} DER site</span>
              <span>{data ? new Date(data.timestamp).toLocaleString() : "Waiting for backend"}</span>
            </div>
            <h1 className="mt-2 text-3xl font-semibold text-slate-950 sm:text-4xl">
              Real-data DER and HEMS dashboard
            </h1>
          </div>

          <div className="flex flex-wrap gap-2">
            {(data?.hems_modes ?? []).map((mode) => (
              <button
                key={mode.id}
                onClick={() => postAction("/hems/mode", { mode: mode.id }, `mode-${mode.id}`)}
                className={`rounded-md border px-3 py-2 text-sm font-semibold transition ${
                  data?.hems_mode === mode.id
                    ? "border-slate-950 bg-slate-950 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:border-slate-500"
                }`}
                disabled={busyAction === `mode-${mode.id}`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </header>

        <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <MetricCard
            icon={Sun}
            label="PV output"
            value={data ? formatPower(data.pv_power_watts) : "..."}
            detail={`${Math.round(pvRatio)}% of ${formatPower(data?.pv_capacity_watts ?? 0)}`}
          />
          <MetricCard
            icon={PlugZap}
            label={`Grid ${gridDirection.toLowerCase()}`}
            value={data ? formatPower(gridPower) : "..."}
            detail={data ? `${formatPower(data.site_load_watts)} site load` : "..."}
          />
          <MetricCard
            icon={Euro}
            label="Market price"
            value={data ? `EUR ${data.tariff_eur_per_kwh.toFixed(4)}` : "..."}
            detail="per kWh"
          />
          <MetricCard
            icon={TrendingUp}
            label="German renewable load"
            value={data ? `${data.energy_feed.renewable_share_load_percent.toFixed(1)}%` : "..."}
            detail={data?.energy_feed.source ?? "Energy feed"}
          />
          <MetricCard
            icon={Battery}
            label="Battery SOC"
            value={data ? `${data.battery_soc_percent.toFixed(1)}%` : "..."}
            detail={data ? formatPower(data.battery_power_watts) : "..."}
          />
        </section>

        <section className="grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">HEMS controller</p>
                <h2 className="mt-1 text-xl font-semibold">{data?.hems_mode_label ?? "Starting"}</h2>
                <p className="mt-1 text-sm text-slate-600">
                  {activeMode?.description ?? "Waiting for live controller state."}
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700">
                <Settings size={17} />
                Open HEMS rules
              </div>
            </div>

            <div className="mt-5 grid gap-3 lg:grid-cols-3">
              <FlowNode label="PV" value={data ? formatPower(data.pv_power_watts) : "..."} tone="amber" />
              <FlowNode
                label="Battery"
                value={data ? formatPower(data.battery_power_watts) : "..."}
                tone={data && data.battery_power_watts < 0 ? "sky" : "emerald"}
              />
              <FlowNode label={gridDirection} value={data ? formatPower(gridPower) : "..."} tone={gridDirection === "Export" ? "emerald" : "rose"} />
            </div>

            <div className="mt-5 grid gap-2">
              {(data?.hems_actions ?? ["Waiting for control action."]).map((action) => (
                <div key={action} className="flex items-start gap-3 rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  <Activity className="mt-0.5 text-slate-500" size={16} />
                  <span>{action}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Real energy feed</p>
            <h2 className="mt-1 text-xl font-semibold">Germany now</h2>
            <div className="mt-5 grid gap-3">
              <FeedRow label="Solar" value={data ? formatMw(data.energy_feed.solar_mw) : "..."} />
              <FeedRow label="Wind" value={data ? formatMw(data.energy_feed.wind_mw) : "..."} />
              <FeedRow label="Hydro" value={data ? formatMw(data.energy_feed.hydro_mw) : "..."} />
              <FeedRow label="Load" value={data ? formatMw(data.energy_feed.load_mw) : "..."} />
              <FeedRow label="Residual load" value={data ? formatMw(data.energy_feed.residual_load_mw) : "..."} />
            </div>
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-5">
          {(data?.ders ?? []).map((der) => (
            <DerCard
              key={der.id}
              der={der}
              busyAction={busyAction}
              onToggle={(id) => {
                if (id === "washing_machine") {
                  postAction(`/ders/${id}/toggle`, { action: "toggle" }, id);
                } else if (id === "ev_charger") {
                  postAction(`/ders/${id}/toggle`, { action: "toggle" }, id);
                } else if (id === "heat_pump") {
                  postAction(`/ders/${id}/toggle`, { action: "toggle" }, id);
                }
              }}
            />
          ))}
        </section>

        <section className="grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Local weather feed</p>
            <h2 className="mt-1 text-xl font-semibold">Open-Meteo radiation</h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <WeatherTile icon={Cloud} label="Cloud cover" value={data ? `${data.cloud.toFixed(0)}%` : "..."} />
              <WeatherTile icon={Thermometer} label="Temperature" value={data ? `${data.temperature.toFixed(1)} C` : "..."} />
              <WeatherTile icon={Sun} label="Irradiance" value={data ? `${data.irradiance_w_m2.toFixed(0)} W/m2` : "..."} />
              <WeatherTile icon={Gauge} label="Wind speed" value={data ? `${data.wind_speed_kmh.toFixed(1)} km/h` : "..."} />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">DER control surface</p>
                <h2 className="mt-1 text-xl font-semibold">Flexible load decisions</h2>
              </div>
              <div className="rounded-md bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">
                {netValueLabel}: EUR {Math.abs(data?.hourly_earnings_eur ?? 0).toFixed(3)}/h
              </div>
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-3">
              <ControlSummary
                label="Washer"
                value={dersById.washing_machine?.running ? formatDuration(dersById.washing_machine.remaining_time) : "Ready"}
                actionLabel={dersById.washing_machine?.running ? "Stop" : "Start"}
                disabled={!data}
                busy={busyAction === "washing_machine"}
                onClick={() => postAction("/ders/washing_machine/toggle", { action: "toggle" }, "washing_machine")}
              />
              <ControlSummary
                label="EV"
                value={data?.ev_connected ? `${data.ev_soc_percent.toFixed(1)}% SOC` : "Unplugged"}
                actionLabel={data?.ev_connected ? "Unplug" : "Plug in"}
                disabled={!data}
                busy={busyAction === "ev_charger"}
                onClick={() => postAction("/ders/ev_charger/toggle", { action: "toggle" }, "ev_charger")}
              />
              <ControlSummary
                label="Heat pump"
                value={data ? `${data.home_temperature_c.toFixed(1)} C` : "..."}
                actionLabel={dersById.heat_pump?.boost_active ? "Auto" : "Boost"}
                disabled={!data}
                busy={busyAction === "heat_pump"}
                onClick={() => postAction("/ders/heat_pump/toggle", { action: "toggle" }, "heat_pump")}
              />
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: typeof Zap;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <Icon className="text-slate-500" size={18} />
      </div>
      <p className="mt-3 text-2xl font-semibold text-slate-950">{value}</p>
      <p className="mt-1 truncate text-sm text-slate-500">{detail}</p>
    </div>
  );
}

function FlowNode({ label, value, tone }: { label: string; value: string; tone: "amber" | "emerald" | "rose" | "sky" }) {
  const tones = {
    amber: "border-amber-200 bg-amber-50 text-amber-900",
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-900",
    rose: "border-rose-200 bg-rose-50 text-rose-900",
    sky: "border-sky-200 bg-sky-50 text-sky-900",
  };

  return (
    <div className={`rounded-lg border p-4 ${tones[tone]}`}>
      <p className="text-sm font-medium opacity-80">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}

function FeedRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-slate-100 pb-2 text-sm last:border-0 last:pb-0">
      <span className="text-slate-500">{label}</span>
      <span className="font-semibold text-slate-950">{value}</span>
    </div>
  );
}

function WeatherTile({ icon: Icon, label, value }: { icon: typeof Zap; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
      <div className="rounded-md bg-slate-100 p-2 text-slate-600">
        <Icon size={18} />
      </div>
      <div>
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <p className="text-base font-semibold">{value}</p>
      </div>
    </div>
  );
}

function DerCard({
  der,
  busyAction,
  onToggle,
}: {
  der: Der;
  busyAction: string | null;
  onToggle: (id: string) => void;
}) {
  const Icon = derIcons[der.id] ?? Zap;
  const percent =
    der.state_of_charge ?? (der.capacity_watts ? Math.min((Math.max(der.power_watts, 0) / der.capacity_watts) * 100, 100) : undefined);
  const hasButton = der.id === "washing_machine" || der.id === "ev_charger" || der.id === "heat_pump";
  const buttonLabel =
    der.id === "washing_machine"
      ? der.running
        ? "Stop"
        : "Start"
      : der.id === "ev_charger"
        ? der.connected
          ? "Unplug"
          : "Plug in"
        : der.boost_active
          ? "Auto"
          : "Boost";

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="rounded-md bg-slate-100 p-2 text-slate-700">
          <Icon size={20} />
        </div>
        <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">
          {der.status}
        </span>
      </div>

      <h3 className="mt-4 text-lg font-semibold text-slate-950">{der.name}</h3>
      <p className="mt-1 text-sm text-slate-500">{der.type.replace("_", " ")}</p>
      <p className="mt-4 text-2xl font-semibold">{formatPower(der.power_watts)}</p>

      {percent !== undefined && (
        <div className="mt-4">
          <div className="flex justify-between text-xs text-slate-500">
            <span>{der.id === "pv" ? "Capacity" : "State of charge"}</span>
            <span>{percent.toFixed(1)}%</span>
          </div>
          <div className="mt-2 h-2 rounded-full bg-slate-100">
            <motion.div
              className="h-full rounded-full bg-slate-950"
              animate={{ width: `${Math.min(percent, 100)}%` }}
              transition={{ duration: 0.4 }}
            />
          </div>
        </div>
      )}

      {der.temperature_c !== undefined && (
        <p className="mt-4 text-sm text-slate-600">
          Indoor {der.temperature_c.toFixed(1)} C / target {der.target_temperature_c?.toFixed(1)} C
        </p>
      )}

      {der.remaining_time !== undefined && der.running && (
        <p className="mt-4 text-sm font-semibold text-slate-700">Remaining {formatDuration(der.remaining_time)}</p>
      )}

      {hasButton && (
        <button
          onClick={() => onToggle(der.id)}
          disabled={busyAction === der.id}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md bg-slate-950 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-wait disabled:bg-slate-400"
        >
          <Power size={16} />
          {busyAction === der.id ? "Working" : buttonLabel}
        </button>
      )}
    </motion.article>
  );
}

function ControlSummary({
  label,
  value,
  actionLabel,
  disabled,
  busy,
  onClick,
}: {
  label: string;
  value: string;
  actionLabel: string;
  disabled: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-xl font-semibold text-slate-950">{value}</p>
      <button
        onClick={onClick}
        disabled={disabled || busy}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800 transition hover:border-slate-500 disabled:cursor-not-allowed disabled:text-slate-400"
      >
        <Zap size={15} />
        {busy ? "Working" : actionLabel}
      </button>
    </div>
  );
}
