# NeuroSim — AI-Powered Neurosurgical Planning

> **NeuroSim** converts MRI brain scans into interactive 3D surgical simulations — giving neurosurgeons real-time physics-based stress analysis, AI clinical risk assessment, and confidence-bounded predictions before the first incision.

Built at **MadData 2025**.

---

## What It Does

1. **Upload** a `.nii.gz` T1 MRI scan (or load the included IXI648 sample)
2. **Segment** — SynthSeg + marching cubes automatically extracts **61 labeled brain structures** as STL meshes
3. **Visualize** — interactive Three.js renderer with color-coded anatomy, X-ray mode, bloom rendering, orbit controls
4. **Simulate** — click any structure → FDM elasticity solver computes **von Mises tissue stress** (kPa) in real time
5. **AI Analysis** — Google Gemini 2.0 streams a full surgical report over WebSocket: deficit predictions, approach recommendations, recovery prognosis
6. **Uncertainty** — Monte Carlo (N=40) with Chebyshev confidence bounds + 12-month neuroplasticity recovery curves

---

## Key Features

| Feature | Description |
|---------|-------------|
| 61-structure brain model | Color-coded regions across 6 lobes; hover to identify, click to analyze |
| Von Mises stress telemetry | Live safety metric — Safe <50 kPa · Caution 50–150 kPa · High Risk >150 kPa |
| Streaming AI clinical report | Gemini 2.0 streams 5-section surgical report over WebSocket in real time |
| No-fly zone enforcement | 10 critical zones (Broca's, motor cortex, brainstem, etc.) with proximity audio alerts |
| Uncertainty quantification | Monte Carlo N=40, Chebyshev bounds, hallucination risk detection |
| 12-month recovery curves | Age-adjusted sigmoid neuroplasticity model; stress decay + function recovery |
| Export surgical plan | One-click structured summary export |
| X-ray transparency mode | See all 61 structures simultaneously through the cortex |
| Awake craniotomy audio | Spatial proximity alerts mirroring intraoperative neuromonitoring |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19 + TypeScript · Three.js r181 · React Three Fiber · Framer Motion 12 · Zustand 5 · Vite 7 |
| **Backend** | FastAPI (Python 3.10+) · Uvicorn · Pydantic v2 · aiofiles |
| **AI / LLM** | Google Gemini 2.0 Flash via OpenRouter · WebSocket streaming |
| **Medical Imaging** | nibabel · scikit-image (marching cubes) · trimesh · SynthSeg |
| **Numerical / Physics** | NumPy · SciPy sparse (FDM Navier-Lamé solver) |
| **Data** | IXI Dataset (T1 MRI) · MNI152 brain template |

---

## Project Structure

```
neurosim/
├── frontend/                    # React + Three.js UI (Vite)
│   └── src/
│       ├── components/          # STLViewer, TelemetryHUD, RecoveryChart, NoFlyZones, …
│       ├── pages/               # NeuroSimPage (main), STLViewerPage
│       ├── hooks/               # useWebSocketFEA, useSimulation
│       ├── utils/               # api.ts, audio.ts
│       └── types/               # TypeScript interfaces
│
├── ml-backend/                  # FastAPI server
│   ├── main.py                  # Routes + WebSocket FEA pipeline
│   ├── gemini_service.py        # Gemini 2.0 clinical analysis
│   ├── fdm_solver.py            # Finite Difference Method elasticity solver
│   ├── uncertainty.py           # Monte Carlo UQ + recovery curves
│   ├── segmentation_service.py  # NIfTI → STL pipeline
│   └── requirements.txt
│
├── scripts/
│   ├── segment.py               # MRI → brain region segmentation (SynthSeg)
│   ├── generate_meshes.py       # NIfTI → STL mesh conversion
│   ├── visualize.py             # Quick 3D mesh preview
│   └── visualize_full.py        # Full 3D visualizer
│
├── stl/                         # 61 pre-segmented brain structure meshes (~690 MB)
├── 3d_meshes/                   # 11 simplified region meshes (~340 MB)
├── segmented_regions/           # Intermediate NIfTI segmentation files
├── IXI648-Guys-1107-T1.nii.gz  # Sample MRI scan (IXI dataset, 7.8 MB)
├── mni152.nii.gz                # MNI152 standard brain template (4.1 MB)
└── pitch_deck.html              # Hackathon pitch deck (open in browser)
```

---

## Quick Start

### 1. Backend

```bash
cd ml-backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env
# Edit .env — add your OPENROUTER_API_KEY
```

```bash
uvicorn main:app --reload --host 0.0.0.0 --port 8001
# API running at http://localhost:8001
```

### 2. Frontend

```bash
cd frontend
npm install --legacy-peer-deps
npm run dev
# Opens at http://localhost:5173
```

---

## Environment Variables

Create `ml-backend/.env`:

```ini
OPENROUTER_API_KEY=your_openrouter_api_key_here
CORS_ORIGINS=http://localhost:5173
```

---

## API Reference

### REST Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/upload` | Upload `.nii.gz` MRI scan |
| `GET` | `/api/stl/{case_id}` | List all 61 STL meshes for a case |
| `GET` | `/api/stl/{case_id}/{filename}` | Download a specific STL mesh |
| `POST` | `/api/fea` | Run FDM stress analysis + Gemini report (HTTP) |
| `GET` | `/api/no-fly-zones` | Get all 10 critical anatomical danger zones |
| `POST` | `/api/proximity-check` | Check proximity to no-fly zones at coordinates |
| `POST` | `/api/what-if` | Compare recovery paths across multiple structures |
| `GET` | `/api/health` | Health check |

### WebSocket

```
ws://localhost:8001/ws/fea/{case_id}
```

Client sends structure selection → server streams back:
1. `solver_start` — FDM solver begins
2. `displacement_field` — stress result + Monte Carlo bounds
3. `clinical_text` × 5 — streamed AI report sections
4. `complete` — full analysis bundle

---

## Physics Model

The FDM elasticity solver models brain tissue as a linear elastic solid:

| Parameter | Value | Source |
|-----------|-------|--------|
| Young's Modulus E | 2,000 Pa | Budday et al. (2017) |
| Poisson's Ratio ν | 0.45 (near-incompressible) | Franceschini et al. (2006) |
| Grid resolution | 12³ – 20³ voxels | Configurable |
| UQ samples | N = 40 (Monte Carlo) | Internal |
| Confidence bounds | Chebyshev inequality | — |

Stress thresholds:
- **Safe**: < 50 kPa
- **Caution**: 50 – 150 kPa
- **High Risk**: > 150 kPa

---

## Pre-Generated Data

The `stl/` directory contains 61 pre-segmented brain structures from the IXI648 sample scan — the app loads these instantly without re-running segmentation.

To regenerate from a new scan:

```bash
python scripts/segment.py          # Segment MRI → NIfTI regions
python scripts/generate_meshes.py  # Convert NIfTI → STL meshes
```

---

## No-Fly Zones

10 critical anatomical regions are enforced as danger zones:

| Zone | Function |
|------|----------|
| Broca's Area (IFG) | Speech production |
| Primary Motor Cortex | Voluntary movement |
| Wernicke's Area | Speech comprehension |
| Visual Cortex (V1) | Primary vision |
| Brainstem | Vital functions (cardiac, respiratory) |
| Hippocampus | Memory consolidation |
| Thalamus | Sensory relay |
| Corpus Callosum | Interhemispheric communication |
| Optic Radiations | Visual pathway |
| Cerebellum | Motor coordination |

---

## License

Research and educational use. MRI data sourced from the [IXI Dataset](https://brain-development.org/ixi-dataset/) (CC BY-SA 3.0).
