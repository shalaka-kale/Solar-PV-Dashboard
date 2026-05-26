# Solar PV DER Dashboard

React + Flask dashboard for a residential DER site in Ulm, Germany.

The backend now combines real public energy feeds with a local DER simulation:

- Open-Meteo current weather and solar radiation for PV production modeling.
- Fraunhofer Energy-Charts `public_power` feed for Germany generation, load, residual load, and renewable share.
- AWATTAR market data for hourly electricity market price.
- Simulated DER fleet: rooftop PV, home battery, EV charger, heat pump, and washing machine.
- Local open HEMS-style controller with self-consumption, price-aware, and grid-support modes.
- OpenEMS-style channel endpoint at `http://127.0.0.1:5000/openems/channels`.

## Run

Install frontend dependencies:

```bash
npm install
```

Install backend dependencies:

```bash
pip install flask flask-cors requests
```

Start the Flask backend:

```bash
python app.py
```

Start the Vite frontend:

```bash
npm run dev
```

Optional environment variables:

```bash
PV_CITY=Ulm
PV_LATITUDE=48.4011
PV_LONGITUDE=9.9876
PV_TIMEZONE=Europe/Berlin
ENERGY_CHARTS_COUNTRY=de
```

## HEMS Notes

The app does not embed the full OpenEMS Java/OSGi runtime. Instead, it exposes a lightweight HEMS rule engine in Flask and an OpenEMS-style channel JSON view. This keeps the dashboard easy to run while preserving the control concepts needed to map the simulated DERs into OpenEMS Edge channels or Home Assistant/OpenHEMS automations later.
