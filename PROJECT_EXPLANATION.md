# DER & HEMS Dashboard - Detailed Project Explanation

## Project Overview

This is a **real-time energy management system dashboard** for monitoring and controlling **Distributed Energy Resources (DER)** in a residential home using a **Home Energy Management System (HEMS)**. The system visualizes live energy flows, weather data, electricity prices, and grid conditions while allowing manual control of flexible loads.

### Key Acronyms
- **DER**: Distributed Energy Resources (PV panels, batteries, EV chargers, heat pumps, etc.)
- **HEMS**: Home Energy Management System (intelligent controller that optimizes energy usage)
- **SOC**: State of Charge (battery/EV percentage)
- **PV**: Photovoltaic (solar panels)

---

## Architecture Overview

```
┌─────────────────────────────────────┐
│     Frontend (React/TypeScript)      │
│        App.tsx - Dashboard UI        │
│    • Real-time data visualization    │
│    • Control surfaces for DER        │
│    • HEMS mode selection             │
└────────────┬────────────────────────┘
             │ HTTP Requests (CORS)
             │ /data endpoint (poll every 5s)
             │ /hems/mode, /ders/*, /machine/*
             │
┌────────────▼────────────────────────┐
│  Backend (Python/Flask - app.py)    │
│     ├─ HEMS Logic & Simulation      │
│     ├─ DER State Management         │
│     ├─ External API Integration     │
│     └─ Control Endpoint Handlers    │
└────────────────────────────────────┘
             │
    ┌────────┼────────┬────────┐
    │        │        │        │
┌───▼─┐  ┌──▼──┐  ┌──▼──┐  ┌─▼────┐
│Open │  │Open │  │Energy│  │Price │
│Meteo│  │Meteo│  │Charts│  │Data  │
│Weather│ │     │  │Data │  │APIs  │
└──────┘  └─────┘  └─────┘  └──────┘
```

---

## Backend (Python Flask) - `app.py`

### Configuration & Constants

The system manages a specific home installation in **Ulm, Germany**:

```python
CITY = "Ulm"
LATITUDE = 48.4011
LONGITUDE = 9.9876
TIMEZONE = "Europe/Berlin"

# Hardware Specs
PV_CAPACITY_WATTS = 6200              # 6.2 kW rooftop solar array
BATTERY_CAPACITY_KWH = 10.0           # 10 kWh home battery
EV_BATTERY_CAPACITY_KWH = 58.0        # 58 kWh EV (Tesla-like)
HEAT_PUMP_POWER_WATTS = 1200          # Space heating/cooling
WASHING_MACHINE_POWER_WATTS = 320     # Flexible load

# Economics
LOW_PRICE_EUR_PER_KWH = 0.08
HIGH_PRICE_EUR_PER_KWH = 0.18
```

### Device State Management

The `der_state` dictionary tracks real-time status of all devices:

```python
der_state = {
    "hems_mode": "self_consumption",      # Active strategy
    "battery_soc": 58.0,                  # Current charge %
    "ev_connected": True,                 # Physical connection
    "ev_soc": 42.0,                       # EV battery %
    "heat_pump_enabled": False,           # Heating active
    "heat_pump_boost_until": 0.0,        # Boost mode timeout
    "home_temperature_c": 19.6,           # Current indoor temp
    "washing_running": False,             # Machine running
    "washing_remaining_time": 0.0,       # Cycle timer
}
```

### Core Functions

#### 1. **Weather Integration** (`get_weather()`)

Fetches real-time weather from **Open-Meteo API**:
- Cloud cover (affects PV output)
- Solar irradiance (W/m²)
- Temperature (affects panel efficiency)
- Wind speed
- Day/night indicator

**Fallback mechanism**: If API fails, uses synthetic weather with hourly daylight variation.

```python
# Example response:
{
    "source": "Open-Meteo current weather",
    "cloud": 45.0,                    # % cloud cover
    "temperature": 18.5,              # °C
    "irradiance_w_m2": 520.0,         # Solar radiation
    "is_day": True
}
```

#### 2. **PV Output Estimation** (`estimate_pv_output()`)

Calculates expected solar power based on:
- **Solar irradiance** from weather
- **Temperature derating**: Panels produce less in heat (4% loss per °C above 25°C)
- **Night factor**: 0% at night
- **Performance ratio**: System efficiency (86%)

```python
power = PV_CAPACITY * (irradiance/1000) * PERFORMANCE_RATIO * temperature_derate
```

#### 3. **Grid Energy Feed** (`get_energy_feed()`)

Fetches German grid composition from **Fraunhofer Energy-Charts API**:
- Current renewable generation (Solar, Wind, Hydro, Biomass) in MW
- Grid demand (Load)
- Renewable percentage
- Cross-border trading

This data informs the "grid_support" HEMS mode.

#### 4. **Electricity Pricing** (`get_electricity_price()`)

Simulates day-ahead pricing (typically from EPEX SPOT or similar):
- Low price periods (€0.08/kWh) → encourage consumption
- High price periods (€0.18/kWh) → encourage export/storage

Used by "price_aware" HEMS mode.

#### 5. **HEMS Controller** (`run_hems_controller()`)

The **brain of the system**. Implements three strategies:

**Mode 1: Self-Consumption** (default)
```
Priority: PV → Home → Battery → Export
- Use solar for home first
- Store surplus in battery
- Export excess to grid
- Best for high self-consumption targets
```

**Mode 2: Price Aware**
```
Priority: Flexible loads depend on market price
- Charge battery when price < €0.08
- Run washing machine when price is low
- Shift EV charging to cheap hours
- Maximize revenue on profitable hours
```

**Mode 3: Grid Support**
```
Priority: Align with German grid green periods
- Shift flexible loads to high renewable periods
- Discharge storage when grid is stressed
- Support grid stability
```

#### 6. **Device Control Endpoints**

The backend exposes REST endpoints for user interactions:

```python
POST /hems/mode           # Switch HEMS mode
POST /ders/{id}/toggle    # Control individual devices
POST /machine/toggle      # Start/stop washing machine

# Example payloads:
{"mode": "price_aware"}
{"action": "start"}       # Start washing machine
{"action": "connect"}     # Plug in EV
{"action": "boost"}       # Boost heat pump for 30 min
```

### Data Flow

1. **Polling cycle** (triggered by frontend every 5 seconds):
   - Fetch weather from Open-Meteo
   - Fetch grid data from Energy-Charts
   - Fetch electricity price
   - Estimate PV output
   - **Run HEMS controller** with current tariff
   - Update device states
   - Build comprehensive snapshot
   - Return to frontend as JSON

---

## Frontend (React/TypeScript) - `App.tsx`

### Main Component Structure

```tsx
App (Root)
├── Header (Title + Mode Selection)
├── Metric Cards Section (5 key metrics)
├── Energy Flow Visualization (Sankey-style)
├── DER Cards Grid (6 device cards)
├── Weather & Control Panel
└── Data Sources (Debug info)
```

### Key Features

#### 1. **Real-time Data Polling**

```typescript
useEffect(() => {
  const interval = setInterval(fetchData, 5000);  // Poll every 5 seconds
  return () => clearInterval(interval);
}, []);
```

Fetches from `http://127.0.0.1:5000/data` and updates all displays instantly.

#### 2. **HEMS Mode Selection**

Three buttons at the top allow users to switch between:
- **Self consumption**: Max local usage
- **Price aware**: Economic optimization
- **Grid support**: Environmental support

Mode change triggers API call: `POST /hems/mode`

#### 3. **Dashboard Metrics** (Top 5 Cards)

| Card | Shows | Unit |
|------|-------|------|
| PV output | Current solar generation | W/kW |
| Grid direction | Export/import to grid | W/kW |
| Market price | Current electricity tariff | €/kWh |
| German renewable load | Grid's green % | % |
| Hourly earnings | Revenue/cost at current tariff | €/h |

#### 4. **Energy Flow Visualization** (Sankey Diagram)

Visual representation of energy streams:

```
        [PV: 3.2 kW]
              │
    ┌─────────┼─────────┐
    │         │         │
[Home: 1.5kW] [Battery: 0.8kW] [Grid: 1.2kW →]
```

Shows:
- PV generation → Home load consumption
- Battery charging/discharging
- Grid import/export

#### 5. **DER Cards** (6 device panels)

Each DER card displays:
- **Icon + Status badge** (e.g., "Charging", "Idle")
- **Current power** (W)
- **State of charge progress bar** (for battery/EV)
- **Control button** (for flexible loads)

Example: EV charger card
```
╔════════════════════╗
║  🚗 EV Charger    ║
║   CHARGING        ║
║                   ║
║   3.2 kW          ║
║   ████████░░ 80%  ║
║ [Unplug] [button] ║
╚════════════════════╝
```

#### 6. **Control Surfaces**

Three interactive controls:

| Control | Actions | Affects |
|---------|---------|---------|
| Washing Machine | Start / Stop | Runs flexible load |
| EV Charger | Plug in / Unplug | Connects to home power |
| Heat Pump | Boost / Auto | 30-min temperature boost |

Each shows:
- Current status (e.g., "42% SOC")
- Action button (toggles state)
- "Working..." feedback during API call

#### 7. **Weather Panel**

Displays Open-Meteo data:
- Cloud cover (%)
- Temperature (°C)
- Solar irradiance (W/m²)
- Wind speed (km/h)

#### 8. **Data Source Attribution**

Footer shows which APIs provided the data:
- Weather: Open-Meteo (live/fallback)
- Grid data: Fraunhofer Energy-Charts (live/fallback)
- Price: Simulated (always live)

---

## Real-World Usage Scenarios

### Scenario 1: Sunny Afternoon with Low Price

**State:**
- PV output: 5.5 kW
- Home load: 1.0 kW
- Electricity price: €0.08/kWh (very cheap)

**HEMS Decision (Price-Aware Mode):**
```
Available power: 5.5 - 1.0 = 4.5 kW

1. Battery at 70%? → Charge to 100% (uses 3.0 kW)
2. EV connected? → Charge to target SOC (uses 1.5 kW)
3. Surplus: 0 kW → Export nothing
```

**User UI Shows:**
- 🟢 Grid Import: 0W (fully self-sufficient)
- 💚 Earning: €0.00/h (all solar used locally)
- ⚡ Battery charging at 3 kW
- 🚗 EV charging at 1.5 kW

### Scenario 2: Cloudy Evening with High Price

**State:**
- PV output: 0.2 kW (almost dark)
- Home load: 1.2 kW
- Electricity price: €0.16/kWh (expensive)

**HEMS Decision (Price-Aware Mode):**
```
Available solar: 0.2 kW
Needed: 1.2 kW
Deficit: 1.0 kW

Battery at 60%? → Discharge 1.0 kW
EV not charging → Keep connected for storage
Don't run washing machine (expensive)
```

**User UI Shows:**
- 🔴 Grid Import: 0 W (battery powers home)
- 💸 Cost: €0.19/h (expensive grid electricity)
- 🔋 Battery discharging at 1 kW
- 🚫 Washing machine: "Not recommended (high price)"

### Scenario 3: German Grid Peak Renewable Period

**State:**
- Wind + Solar generation: 60% of German grid
- Current time: 14:00 (afternoon)

**HEMS Decision (Grid-Support Mode):**
```
Grid is 60% green → Favorable period
- Shift flexible loads to NOW
- Start washing machine immediately
- Charge EV at maximum
- Charge battery from grid (green energy!)
```

**User UI Shows:**
- 🟢 German renewable load: 65%
- ⚡ Flexible loads active (maximize green consumption)

---

## Data Types & Flow

### API Response Structure

```json
{
  "city": "Ulm",
  "timestamp": "2024-11-15T14:30:00Z",
  
  "weather": {
    "cloud": 35.0,
    "temperature": 18.5,
    "irradiance_w_m2": 620.0,
    "wind_speed_kmh": 12.0
  },
  
  "power_data": {
    "pv_power_watts": 3250,
    "home_load_watts": 1500,
    "grid_feed_watts": 1750,
    "grid_import_watts": 0,
    "battery_power_watts": -800,  // Negative = charging
    "tariff_eur_per_kwh": 0.12
  },
  
  "ders": [
    {
      "id": "pv",
      "name": "Rooftop PV",
      "type": "generation",
      "power_watts": 3250,
      "capacity_watts": 6200,
      "status": "Live irradiance model"
    },
    {
      "id": "battery",
      "name": "Home battery",
      "type": "storage",
      "power_watts": -800,
      "capacity_kwh": 10.0,
      "state_of_charge": 58.0,
      "status": "Charging"
    },
    // ... more DERs
  ],
  
  "energy_feed": {
    "solar_mw": 28000,
    "wind_mw": 15000,
    "renewable_share_load_percent": 58.5
  },
  
  "hems_mode": "price_aware",
  "hems_modes": [
    {
      "id": "self_consumption",
      "label": "Self consumption",
      "description": "Use local PV first..."
    },
    // ... more modes
  ]
}
```

---

## Key Technologies

### Backend
- **Flask**: Lightweight Python web framework
- **Flask-CORS**: Cross-Origin Resource Sharing for frontend
- **Requests**: HTTP client for external APIs
- **datetime/timezone**: Timezone-aware timestamps

### Frontend
- **React 18**: Component-based UI
- **TypeScript**: Type safety
- **Tailwind CSS**: Utility-first styling
- **Framer Motion**: Smooth animations (progress bars, cards)
- **Lucide Icons**: SVG icon library (weather, power, etc.)

### External APIs
- **Open-Meteo**: Real-time weather (free, no auth)
- **Fraunhofer Energy-Charts**: German grid data (free, no auth)
- **Simulated price data**: Synthetic electricity pricing

---

## Caching & Performance

The backend implements intelligent caching:

```python
def cached_value(key, ttl_seconds, loader, fallback):
    # Returns cached value if < ttl_seconds old
    # If API fails, returns stale cache or fallback
    # Prevents rate limiting and reduces latency
```

Cache TTLs:
- Weather: 60 seconds
- Energy feed: 300 seconds
- Price: 3600 seconds

If APIs fail, system falls back to synthetic data so dashboard keeps running.

---

## System Limitations & Notes

1. **Simulation-based**: Device states (battery charge, EV SOC) don't persist; they're calculated estimates
2. **No real device communication**: Backend doesn't connect to actual hardware; it's a demo/visualization
3. **German-focused**: Grid data and pricing are Germany-specific
4. **Single home**: Configuration is hardcoded for Ulm location
5. **OpenEMS compatibility**: Has `/openems/channels` endpoint for integration with OpenEMS energy management platform

---

## Summary

This is a **sophisticated energy management visualization and control system** that:

✅ Pulls real-time weather and grid data
✅ Estimates home solar generation
✅ Implements three intelligent control strategies (HEMS modes)
✅ Simulates flexible load scheduling
✅ Provides beautiful real-time dashboard
✅ Allows manual device control
✅ Calculates energy economics (revenue/cost)

It demonstrates how modern smart homes can optimize energy consumption based on multiple factors: weather, grid conditions, electricity prices, and user preferences.
