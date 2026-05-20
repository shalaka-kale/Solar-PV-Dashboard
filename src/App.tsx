import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Sun, Cloud, Zap, TrendingUp, Euro } from "lucide-react";

type PVData = {
  cloud: number;
  temperature: number;
  pv_power_watts: number;
  grid_feed_watts: number;
  tariff_eur_per_kwh: number;
  hourly_earnings_eur: number;
  city: string;
  timestamp: string;
  machine_running: boolean;
  machine_remaining_time: number;
  machine_pv_usage_watts: number;
  machine_grid_usage_watts: number;
  can_run_machine: boolean;
  machine_power: number;
};

export default function App() {
  const [data, setData] = useState<PVData | null>(null);
  const [isTogglingMachine, setIsTogglingMachine] = useState(false);
  const [displayTime, setDisplayTime] = useState(0);

  async function fetchData() {
    try {
      const response = await fetch("http://127.0.0.1:5000/data");
      const json = await response.json();
      setData(json);
      if (json.machine_running) {
        setDisplayTime(Math.ceil(json.machine_remaining_time));
      }
    } catch (error) {
      console.error(error);
    }
  }

  async function toggleWashingMachine() {
    setIsTogglingMachine(true);
    try {
      const response = await fetch("http://127.0.0.1:5000/machine/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle" })
      });
      await response.json();
      await fetchData();
    } catch (error) {
      console.error(error);
    } finally {
      setIsTogglingMachine(false);
    }
  }

  useEffect(() => {
    fetchData();

    const interval = setInterval(fetchData, 5000);

    const timerInterval = setInterval(() => {
      setDisplayTime(prev => Math.max(0, prev - 1));
    }, 1000);

    return () => {
      clearInterval(interval);
      clearInterval(timerInterval);
    };
  }, []);

  const cloudOpacity = data ? data.cloud / 100 : 0.3;
  const tariffTier = data
    ? data.tariff_eur_per_kwh >= 0.20
      ? "High"
      : data.tariff_eur_per_kwh >= 0.10
        ? "Normal"
        : "Low"
    : "—";
  const tariffColor = data
    ? data.tariff_eur_per_kwh >= 0.20
      ? "text-red-600"
      : data.tariff_eur_per_kwh >= 0.10
        ? "text-amber-600"
        : "text-green-600"
    : "text-gray-600";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 py-8">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <motion.header
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-10 text-center"
        >
          <p className="inline-flex rounded-full bg-amber-100 px-4 py-2 text-sm font-semibold uppercase tracking-[0.32em] text-amber-700">
            Solar PV Insights
          </p>
          <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl">
            Live PV Solar Dashboard
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
            Real-time weather data from OpenWeatherMap • Live electricity market prices from AWATTAR API
          </p>
        </motion.header>

        <div className="grid gap-6 lg:grid-cols-2 items-stretch">
          <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-b from-sky-100 via-slate-50 to-white p-6 shadow-[0_35px_80px_-40px_rgba(15,23,42,0.35)] ring-1 ring-slate-200/60 flex flex-col">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-[radial-gradient(circle_at_top,_rgba(251,191,36,0.18),transparent_70%)]" />
            <div className="pointer-events-none absolute -right-16 top-10 h-40 w-40 rounded-full bg-cyan-200/40 blur-3xl" />
            <div className="pointer-events-none absolute -left-16 top-28 h-32 w-32 rounded-full bg-amber-200/30 blur-3xl" />
            <div className="relative flex flex-col items-center gap-6 pt-6">
              <motion.div
                className="sun relative flex items-center justify-center"
                animate={{ scale: [1, 1.07, 1] }}
                transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
                style={{ opacity: 1 - cloudOpacity * 0.65 }}
              >
                <span className="sun-core" />
                {Array.from({ length: 10 }).map((_, index) => (
                  <span key={index} className={`sun-ray sun-ray-${index + 1}`} />
                ))}
              </motion.div>
              <div className="space-y-2 text-center">
                <p className="text-sm uppercase tracking-[0.3em] text-slate-400">
                  Weather-powered PV view
                </p>
                <h2 className="text-3xl font-semibold text-slate-950">
                  Sun, clouds, and panels in one glance
                </h2>
              </div>
              <div className="relative w-full max-w-4xl">
                <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-slate-950/10 to-transparent" />
                <div className="solar-field grid gap-4 sm:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <motion.div
                      key={i}
                      initial={{ y: 40, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      transition={{ delay: 0.08 * i, duration: 0.5 }}
                      className="solar-panel relative h-28 overflow-hidden rounded-3xl border border-slate-900/10 shadow-lg"
                    />
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="flex flex-col rounded-[2rem] bg-white p-6 shadow-lg ring-1 ring-slate-200/60">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-500">Live PV analytics</p>
                <h3 className="mt-2 text-2xl font-semibold text-slate-950">Fast insight cards</h3>
              </div>
              <span className="rounded-full bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-700">
                Updates every 5s
              </span>
            </div>
            <div className="mt-6 grid gap-4 flex-1">
              <div className="flex items-center gap-4 rounded-[1.75rem] bg-slate-950/5 p-4">
                <div className="rounded-2xl bg-sky-500/10 p-3 text-sky-600">
                  <Cloud size={28} />
                </div>
                <div>
                  <p className="text-sm text-slate-500">Cloud cover</p>
                  <p className="text-xl font-semibold text-slate-950">{data ? `${data.cloud}%` : "..."}</p>
                </div>
              </div>
              <div className="flex items-center gap-4 rounded-[1.75rem] bg-slate-950/5 p-4">
                <div className="rounded-2xl bg-amber-500/10 p-3 text-amber-600">
                  <Sun size={28} />
                </div>
                <div>
                  <p className="text-sm text-slate-500">Temperature</p>
                  <p className="text-xl font-semibold text-slate-950">{data ? `${data.temperature}°C` : "..."}</p>
                </div>
              </div>
              <div className="flex items-center gap-4 rounded-[1.75rem] bg-slate-950/5 p-4">
                <div className="rounded-2xl bg-yellow-400/15 p-3 text-yellow-600">
                  <Zap size={28} />
                </div>
                <div>
                  <p className="text-sm text-slate-500">PV output</p>
                  <p className="text-xl font-semibold text-slate-950">{data ? `${data.pv_power_watts} W` : "..."}</p>
                </div>
              </div>
            </div>
          </section>
        </div>

        <section className="mt-6 rounded-[2rem] bg-white p-6 shadow-lg ring-1 ring-slate-200/60">
          <div className="flex flex-col gap-4">
            <div>
              <h3 className="text-xl font-semibold text-slate-950">Power generation</h3>
              <p className="mt-2 text-sm text-slate-500">A quick view of the current PV output relative to capacity.</p>
            </div>
            <div className="mt-2 h-5 overflow-hidden rounded-full bg-slate-200">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500"
                animate={{ width: data ? `${Math.min(data.pv_power_watts / 20, 100)}%` : "32%" }}
                transition={{ duration: 1.2 }}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-slate-500">Capacity</span>
              <span className="inline-flex items-center rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700">
                {data ? `${Math.min(Math.round(data.pv_power_watts / 20), 100)}%` : "..."}
              </span>
            </div>
          </div>
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="rounded-[2rem] bg-gradient-to-br from-green-50 to-emerald-50 p-6 shadow-lg ring-1 ring-green-200/60">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h3 className="text-xl font-semibold text-slate-950">Grid feed & tariffs</h3>
                <p className="mt-2 text-sm text-slate-600">Real AWATTAR market prices • Energy exported to grid</p>
              </div>
              <div className="flex items-center gap-2 rounded-full bg-green-100 px-3 py-1">
                <TrendingUp size={16} className="text-green-600" />
                <span className={`text-sm font-semibold ${tariffColor}`}>{tariffTier}</span>
              </div>
            </div>
            <div className="space-y-3">
              <motion.div
                className="flex items-center justify-between p-4 rounded-[1.5rem] bg-white/70"
                animate={{ opacity: [0.8, 1, 0.8] }}
                transition={{ duration: 3 }}
              >
                <div>
                  <p className="text-sm text-slate-500">Grid feed</p>
                  <p className="text-2xl font-bold text-slate-950">{data ? `${data.grid_feed_watts.toFixed(0)} W` : "..."}</p>
                </div>
              </motion.div>
              <div className="flex items-center justify-between p-4 rounded-[1.5rem] bg-white/70">
                <div>
                  <p className="text-sm text-slate-500">Tariff</p>
                  <p className="text-2xl font-bold text-emerald-600">{data ? `€${data.tariff_eur_per_kwh.toFixed(4)}/kWh` : "..."}</p>
                </div>
                <Euro size={28} className="text-emerald-600" />
              </div>
              <motion.div
                className="flex items-center justify-between p-4 rounded-[1.5rem] bg-gradient-to-r from-emerald-100 to-green-100"
                initial={{ scale: 0.95 }}
                animate={{ scale: 1 }}
                transition={{ duration: 2 }}
              >
                <div>
                  <p className="text-sm text-emerald-700 font-medium">Hourly earnings</p>
                  <p className="text-2xl font-bold text-emerald-900">{data ? `€${data.hourly_earnings_eur.toFixed(3)}/h` : "..."}</p>
                </div>
              </motion.div>
            </div>
          </section>

          <section className="rounded-[2rem] bg-gradient-to-br from-slate-950 via-slate-800 to-sky-700 p-6 text-white shadow-2xl">
            <p className="text-sm uppercase tracking-[0.28em] text-sky-200/80">Why this matters</p>
            <h3 className="mt-4 text-2xl font-semibold">Real market prices + Live generation</h3>
            <p className="mt-4 leading-7 text-slate-100/90">
              Watch actual German electricity market prices from AWATTAR while monitoring your PV generation in real-time. Maximize earnings when prices peak.
            </p>
          </section>
        </div>

        <section className="mt-6 rounded-[2rem] bg-gradient-to-br from-blue-50 to-indigo-50 p-6 shadow-lg ring-1 ring-blue-200/60">
          <div className="mb-4">
            <h3 className="text-lg font-semibold text-slate-950">Power Flow Grid</h3>
            <p className="mt-1 text-xs text-slate-600">Real-time energy distribution</p>
          </div>

          <div className="relative mb-4">
            {/* SVG Grid Visualization */}
            <svg viewBox="0 0 1000 320" className="w-full h-auto" style={{ maxHeight: "220px" }}>
              {/* Grid lines */}
              <defs>
                <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#e2e8f0" strokeWidth="0.5" />
                </pattern>
              </defs>
              <rect width="1000" height="320" fill="url(#grid)" />

              {/* PV Generation Box - Left */}
              <motion.g
                animate={{ y: [0, -3, 0] }}
                transition={{ repeat: Infinity, duration: 2 }}
              >
                <rect x="50" y="60" width="110" height="80" rx="10" fill="#fbbf24" opacity="0.15" stroke="#f59e0b" strokeWidth="2" />
                <text x="105" y="105" textAnchor="middle" className="text-lg">☀️</text>
                <text x="105" y="125" textAnchor="middle" className="text-xs font-semibold fill-amber-900">PV</text>
                <text x="105" y="140" textAnchor="middle" className="text-xs fill-amber-700">
                  {data ? `${Math.round(data.pv_power_watts)}W` : "..."}
                </text>
              </motion.g>

              {/* Machine Box - Center */}
              <motion.g
                animate={data?.machine_running ? { scale: [1, 1.06, 1] } : {}}
                transition={{ repeat: Infinity, duration: 1.5 }}
              >
                <rect x="420" y="100" width="110" height="100" rx="10" fill={data?.machine_running ? "#3b82f6" : "#e5e7eb"} opacity="0.2" stroke={data?.machine_running ? "#3b82f6" : "#9ca3af"} strokeWidth="2" strokeDasharray={data?.machine_running ? "0" : "4,4"} />
                <text x="475" y="140" textAnchor="middle" className="text-xl">🧺</text>
                <text x="475" y="160" textAnchor="middle" className={`text-xs font-semibold ${data?.machine_running ? "fill-blue-700" : "fill-slate-500"}`}>
                  {data?.machine_running ? "RUN" : "IDLE"}
                </text>
                {data?.machine_running && (
                  <text x="475" y="175" textAnchor="middle" className="text-xs fill-blue-600 font-bold">
                    {data ? `${data.machine_power}W` : ""}
                  </text>
                )}
              </motion.g>

              {/* Realistic Electricity Grid - Right */}
              <motion.g
                animate={{ opacity: [0.85, 1, 0.85] }}
                transition={{ repeat: Infinity, duration: 2.5 }}
              >
                {/* Grid background */}
                <rect x="815" y="50" width="160" height="140" rx="8" fill={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} opacity="0.05" stroke={data && data.grid_feed_watts > 0 ? "#059669" : "#dc2626"} strokeWidth="1.5" />
                
                {/* Grid title */}
                <text x="895" y="66" textAnchor="middle" className="text-xs font-bold fill-slate-900">
                  ⚡ POWER GRID
                </text>
                
                {/* LEFT SUBSTATION */}
                {/* Substation structure */}
                <rect x="825" y="80" width="35" height="40" rx="3" fill="none" stroke={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} strokeWidth="2" opacity="0.8" />
                <line x1="835" y1="80" x2="835" y2="120" stroke={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} strokeWidth="2.5" opacity="0.7" />
                <line x1="850" y1="80" x2="850" y2="120" stroke={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} strokeWidth="2.5" opacity="0.7" />
                <circle cx="835" cy="85" r="2.5" fill={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} />
                <circle cx="850" cy="85" r="2.5" fill={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} />
                
                {/* CENTER TRANSFORMER */}
                {/* Transformer coil representation */}
                <circle cx="895" cy="100" r="15" fill="none" stroke={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} strokeWidth="2.5" opacity="0.9" />
                <circle cx="895" cy="100" r="9" fill="none" stroke={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} strokeWidth="1.5" opacity="0.7" />
                <circle cx="895" cy="100" r="3" fill={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} opacity="0.9" />
                
                {/* Connection lines to transformer */}
                <line x1="860" y1="100" x2="880" y2="100" stroke={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} strokeWidth="2" opacity="0.8" />
                <line x1="910" y1="100" x2="930" y2="100" stroke={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} strokeWidth="2" opacity="0.8" />
                
                {/* RIGHT DISTRIBUTION POINT */}
                {/* Distribution hub */}
                <rect x="930" y="85" width="30" height="30" rx="3" fill="none" stroke={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} strokeWidth="2" opacity="0.8" />
                <line x1="935" y1="100" x2="960" y2="100" stroke={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} strokeWidth="1.5" opacity="0.6" />
                <line x1="945" y1="90" x2="945" y2="110" stroke={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} strokeWidth="1.5" opacity="0.6" />
                <circle cx="945" cy="100" r="2" fill={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} opacity="0.8" />
                
                {/* Power flow direction with animated arrow */}
                {data && data.grid_feed_watts > 0 ? (
                  <>
                    <path d="M 870 115 L 920 115" stroke="#10b981" strokeWidth="2.5" fill="none" markerEnd="url(#arrow-green)" opacity="0.9" />
                    <text x="895" y="128" textAnchor="middle" className="text-xs font-bold fill-green-700">EXPORT</text>
                  </>
                ) : (
                  <>
                    <path d="M 920 115 L 870 115" stroke="#ef4444" strokeWidth="2.5" fill="none" markerEnd="url(#arrow-red)" opacity="0.9" />
                    <text x="895" y="128" textAnchor="middle" className="text-xs font-bold fill-red-700">IMPORT</text>
                  </>
                )}
                
                {/* Power value */}
                <text x="895" y="157" textAnchor="middle" className="text-xs font-bold fill-slate-800">
                  {data ? `${Math.round(Math.abs(data.grid_feed_watts))}W` : "..."}
                </text>
              </motion.g>

              {/* Flow arrows */}
              <defs>
                <marker id="arrowhead" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto">
                  <polygon points="0 0, 10 3, 0 6" fill="#3b82f6" />
                </marker>
                <marker id="arrowhead-grid" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto">
                  <polygon points="0 0, 10 3, 0 6" fill={data && data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"} />
                </marker>
              </defs>

              {/* Flow from PV to Machine */}
              {data?.machine_running && (
                <motion.line
                  x1="160" y1="100"
                  x2="420" y2="145"
                  stroke="#3b82f6"
                  strokeWidth="2.5"
                  markerEnd="url(#arrowhead)"
                  initial={{ strokeDashoffset: 15 }}
                  animate={{ strokeDashoffset: 0 }}
                  transition={{ repeat: Infinity, duration: 1.5, ease: "linear" }}
                  strokeDasharray="15"
                />
              )}

              {/* Flow from PV to Grid */}
              {data && data.grid_feed_watts > 0 && (
                <motion.line
                  x1="160" y1="100"
                  x2="840" y2="100"
                  stroke={data.grid_feed_watts > 0 ? "#10b981" : "#ef4444"}
                  strokeWidth="2.5"
                  markerEnd="url(#arrowhead-grid)"
                  initial={{ strokeDashoffset: 25 }}
                  animate={{ strokeDashoffset: 0 }}
                  transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
                  strokeDasharray="25"
                />
              )}

              {/* Flow from Grid to Machine */}
              {data?.machine_running && data.machine_pv_usage_watts < data.machine_power && (
                <motion.line
                  x1="840" y1="100"
                  x2="530" y2="145"
                  stroke="#ef4444"
                  strokeWidth="2.5"
                  markerEnd="url(#arrowhead-grid)"
                  initial={{ strokeDashoffset: 25 }}
                  animate={{ strokeDashoffset: 0 }}
                  transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
                  strokeDasharray="25"
                />
              )}
            </svg>
          </div>

          {/* Machine Control and Stats */}
          <div className="grid gap-3 lg:grid-cols-3">
            <div className="rounded-[1rem] bg-white/70 p-4">
              <p className="text-xs text-slate-600 mb-2 font-medium">Machine</p>
              <motion.button
                disabled={isTogglingMachine || !data}
                onClick={toggleWashingMachine}
                className={`w-full py-2 px-3 rounded-[0.875rem] text-sm font-semibold transition-all ${
                  data?.machine_running
                    ? "bg-red-500 hover:bg-red-600 text-white cursor-pointer"
                    : data
                      ? "bg-blue-500 hover:bg-blue-600 text-white cursor-pointer"
                      : "bg-slate-200 text-slate-400 cursor-not-allowed"
                }`}
                whileHover={data ? { scale: 1.05 } : {}}
                whileTap={data ? { scale: 0.95 } : {}}
              >
                {isTogglingMachine ? "..." : data?.machine_running ? "Stop" : "Turn On"}
              </motion.button>
              {data?.machine_running && (
                <div className="mt-2 text-center">
                  <p className="text-xs font-bold text-blue-700">
                    {Math.floor(displayTime / 60)}:{String(displayTime % 60).padStart(2, "0")}
                  </p>
                </div>
              )}
            </div>

            <div className="rounded-[1rem] bg-white/70 p-4">
              <p className="text-xs text-slate-600 mb-2 font-medium">Power</p>
              <div className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">From PV:</span>
                  <span className="font-bold text-blue-600">{data ? `${Math.round(data.machine_pv_usage_watts)}W` : "..."}</span>
                </div>
                {data?.machine_running && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">From Grid:</span>
                    <span className="font-bold text-red-600">{data ? `${Math.round(data.machine_grid_usage_watts)}W` : "..."}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-[1rem] bg-gradient-to-br from-emerald-100 to-green-100 p-4">
              <p className="text-xs text-emerald-700 font-semibold mb-1">Earnings/sec</p>
              <p className="text-lg font-bold text-emerald-900">{data ? `€${(data.hourly_earnings_eur / 3600).toFixed(4)}` : "..."}</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

