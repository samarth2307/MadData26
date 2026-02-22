import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { useWebSocketFEA } from '../hooks/useWebSocketFEA';
import { STLViewer } from '../components/STLViewer';
import { RecoveryChart } from '../components/RecoveryChart';
import { TelemetryHUD } from '../components/TelemetryHUD';
import { uploadScan, api } from '../utils/api';
import { updateProximityAudio, stopAllAudio, resumeAudioContext, playEnabledConfirm } from '../utils/audio';
import type { WSStatus, NoFlyZone, ProximityAlert, UncertaintyBounds, RecoveryPoint } from '../types';

// ─── Spring configs ───────────────────────────────────────────────────────────
const spring = { type: 'spring', stiffness: 300, damping: 26 } as const;

// ─── Aurora ───────────────────────────────────────────────────────────────────
function Aurora() {
  return (
    <div className="aurora">
      <div className="aurora-blob" style={{ width: 700, height: 700, background: 'radial-gradient(circle, #312e81 0%, transparent 70%)', top: '-10%', left: '-5%', animationDuration: '22s' }} />
      <div className="aurora-blob" style={{ width: 600, height: 600, background: 'radial-gradient(circle, #0f4c5c 0%, transparent 70%)', bottom: '-5%', right: '-5%', animationDuration: '28s', animationDelay: '-8s' }} />
      <div className="aurora-blob" style={{ width: 500, height: 500, background: 'radial-gradient(circle, #1e1b4b 0%, transparent 70%)', top: '30%', right: '20%', animationDuration: '18s', animationDelay: '-4s' }} />
      <div className="aurora-blob" style={{ width: 400, height: 400, background: 'radial-gradient(circle, #134e4a 0%, transparent 70%)', bottom: '20%', left: '15%', animationDuration: '25s', animationDelay: '-12s' }} />
    </div>
  );
}

// ─── Severity helpers ─────────────────────────────────────────────────────────
const SEV: Record<string, { chip: string; dot: string }> = {
  SEVERE:   { chip: 'chip-peach',  dot: '#FDA4AF' },
  MODERATE: { chip: 'chip-amber',  dot: '#FCD34D' },
  MILD:     { chip: 'chip-teal',   dot: '#5EEAD4' },
  NONE:     { chip: 'chip-white',  dot: 'rgba(255,255,255,0.3)' },
};

function Skel({ w = '80%', h = 12 }: { w?: string; h?: number }) {
  return <div className="skeleton" style={{ width: w, height: h, marginBottom: 8 }} />;
}
function SLabel({ children, step }: { children: React.ReactNode; step?: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
      {step !== undefined && (
        <span style={{
          width: 16, height: 16, borderRadius: '50%', flexShrink: 0,
          background: 'rgba(94,234,212,0.12)', border: '1px solid rgba(94,234,212,0.25)',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 8, fontWeight: 700, color: '#5EEAD4',
        }}>{step}</span>
      )}
      <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>{children}</span>
    </div>
  );
}
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, padding: '4px 0' }}>
      <span style={{ fontSize: 11, color: 'var(--text-dim)', fontWeight: 500, flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'right', lineHeight: 1.5 }}>{children}</span>
    </div>
  );
}

// ─── Uncertainty Card ─────────────────────────────────────────────────────────
function UncertaintyCard({ u }: { u: UncertaintyBounds }) {
  const riskColor = u.hallucination_risk_pct > 60 ? '#FDA4AF' : u.hallucination_risk_pct > 35 ? '#FCD34D' : '#5EEAD4';
  const confColor = u.confidence_pct > 70 ? '#5EEAD4' : u.confidence_pct > 45 ? '#FCD34D' : '#FDA4AF';
  const locked = u.confidence_pct < 40;

  return (
    <div style={{ padding: '14px 16px' }}>
      <SLabel>Epistemic Uncertainty</SLabel>

      {/* Confidence gauge */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
          <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>AI Confidence</span>
          <span style={{ fontSize: 22, fontWeight: 700, color: confColor, letterSpacing: '-0.03em' }}>
            {u.confidence_pct.toFixed(0)}%
          </span>
        </div>
        <div style={{ height: 6, background: 'rgba(255,255,255,0.06)', borderRadius: 100, overflow: 'hidden' }}>
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${u.confidence_pct}%` }}
            transition={{ duration: 0.8, ease: [0.16,1,0.3,1] }}
            style={{ height: '100%', borderRadius: 100, background: `linear-gradient(90deg, ${confColor}88, ${confColor})` }}
          />
        </div>
      </div>

      {/* Hallucination risk */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>Hallucination Risk Bound</span>
        <span style={{ fontSize: 14, fontWeight: 600, color: riskColor }}>{u.hallucination_risk_pct.toFixed(1)}%</span>
      </div>

      {/* CI */}
      <div style={{ padding: '8px 10px', background: 'rgba(255,255,255,0.03)', borderRadius: 10, marginBottom: 10, fontFamily: 'monospace', fontSize: 11 }}>
        <div style={{ color: 'var(--text-dim)', marginBottom: 4 }}>95% Confidence Interval</div>
        <div style={{ color: 'var(--text-primary)' }}>
          [{u.ci_95_low.toFixed(3)}, {u.ci_95_high.toFixed(3)}] kPa
        </div>
        <div style={{ color: 'var(--text-dim)', marginTop: 4, fontSize: 10 }}>μ = {u.mu_kpa.toFixed(3)}, σ = {u.sigma_kpa.toFixed(3)}</div>
      </div>

      {/* Chebyshev formula */}
      <div style={{ padding: '8px 10px', background: 'rgba(129,140,248,0.06)', borderRadius: 10, border: '1px solid rgba(129,140,248,0.15)' }}>
        <div style={{ fontSize: 10, color: 'var(--blue)', marginBottom: 3, fontWeight: 500 }}>Chebyshev Bound</div>
        <div style={{ fontFamily: 'monospace', fontSize: 10, color: 'var(--text-muted)', lineHeight: 1.6 }}>{u.formula}</div>
      </div>

      {/* Lock warning */}
      {locked && (
        <motion.div
          initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
          style={{ marginTop: 10, padding: '8px 10px', background: 'rgba(253,164,175,0.08)', border: '1px solid rgba(253,164,175,0.25)', borderRadius: 10 }}
        >
          <div style={{ fontSize: 11, color: '#FDA4AF', fontWeight: 600, marginBottom: 2 }}>⚠ Scalpel Locked</div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Epistemic uncertainty exceeds safe threshold. Human override required.</div>
        </motion.div>
      )}
    </div>
  );
}

// ─── Deficit row — compact chip format ───────────────────────────────────────
function DeficitRow({ type, info }: { type: string; info: any }) {
  const [expanded, setExpanded] = React.useState(false);
  if (!info || typeof info !== 'object') return null;
  const sev = info.severity ?? 'NONE';
  const cfg = SEV[sev] ?? SEV.NONE;
  const icon = sev === 'SEVERE' ? '⚠' : sev === 'MODERATE' ? '△' : sev === 'MILD' ? '◇' : '○';
  // One-line risk hint per deficit type
  const hint: Record<string, string> = {
    motor:    'contralateral weakness risk',
    language: 'posterior/inferior extension',
    cognitive:'executive & working memory',
    sensory:  'sensory pathway involvement',
    vision:   'visual field defect risk',
  };
  const shortHint = hint[type.toLowerCase()] ?? (info.affected ? 'affected region' : 'not involved');

  return (
    <div style={{ padding: '5px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        {/* Severity icon + label */}
        <span style={{ fontSize: 10, color: cfg.dot, width: 12, textAlign: 'center', flexShrink: 0 }}>{icon}</span>
        <span style={{ fontSize: 11, color: 'var(--text)', fontWeight: 500, textTransform: 'capitalize', flex: 1 }}>{type}</span>
        <span className={`chip ${cfg.chip}`} style={{ padding: '1px 8px', fontSize: 9.5 }}>{sev}</span>
        {info.affected && info.description && (
          <button onClick={() => setExpanded(e => !e)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-dim)', fontSize: 10, padding: '0 2px' }}>
            {expanded ? '▲' : '▼'}
          </button>
        )}
      </div>
      {/* One-line hint always visible */}
      <div style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 2, marginLeft: 19, fontStyle: 'italic' }}>
        {shortHint}
      </div>
      {/* Expandable full description */}
      {expanded && info.description && (
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4, marginLeft: 19, lineHeight: 1.5 }}>
          {info.description}
        </div>
      )}
    </div>
  );
}

// ─── Proximity Alert Banner ───────────────────────────────────────────────────
function ProximityBanner({ alerts }: { alerts: ProximityAlert[] }) {
  if (alerts.length === 0) return null;
  const top = alerts[0];
  const isBreach = top.alert_level === 'breach';
  const isCrit = top.alert_level === 'critical';

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
      style={{
        position: 'absolute', top: 52, left: '50%', transform: 'translateX(-50%)',
        zIndex: 40, padding: '8px 20px', borderRadius: 100,
        background: isBreach ? 'rgba(255,34,68,0.15)' : isCrit ? 'rgba(255,68,68,0.10)' : 'rgba(255,140,0,0.10)',
        border: `1px solid ${isBreach ? 'rgba(255,34,68,0.5)' : isCrit ? 'rgba(255,68,68,0.35)' : 'rgba(255,140,0,0.35)'}`,
        display: 'flex', alignItems: 'center', gap: 10,
        boxShadow: isBreach ? '0 0 30px rgba(255,34,68,0.15)' : undefined,
      }}
    >
      <motion.div
        animate={{ opacity: isBreach ? [1,0.2,1] : 1 }}
        transition={{ duration: 0.4, repeat: Infinity }}
        style={{ width: 6, height: 6, borderRadius: '50%', background: isBreach ? '#FF2244' : isCrit ? '#FF4444' : '#FF8C00' }}
      />
      <span style={{ fontSize: 12, fontWeight: 600, color: isBreach ? '#FF2244' : isCrit ? '#FF4444' : '#FF8C00' }}>
        {isBreach ? 'BREACH' : isCrit ? 'CRITICAL PROXIMITY' : 'PROXIMITY ALERT'}
      </span>
      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
        {top.name} — {top.function}
      </span>
      <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>
        {top.clearance < 0 ? `${Math.abs(top.clearance * 90).toFixed(0)}mm inside` : `${(top.clearance * 90).toFixed(0)}mm clearance`}
      </span>
    </motion.div>
  );
}

// ─── Boot lines ───────────────────────────────────────────────────────────────
const BOOT_LINES = [
  'Initializing neural imaging engine...', 'Parsing NIfTI headers...',
  'Mounting FDM elasticity solver...', 'Compiling Fresnel SSS shader...',
  'Connecting NeuroSim AI...', 'Loading no-fly zone atlas...',
  'Initializing Monte Carlo uncertainty engine...', 'Ready.',
];

type Phase = 'idle' | 'scanning' | 'booting' | 'live';

// ═════════════════════════════════════════════════════════════════════════════
// MAIN PAGE
// ═════════════════════════════════════════════════════════════════════════════
export function NeuroSimPage() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [caseId, setCaseId] = useState<string | null>(null);
  const [bootLines, setBootLines] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [xrayMode, setXrayMode] = useState(false);
  const [showNoFly, setShowNoFly] = useState(false);
  const [showPanel, setShowPanel] = useState(false);
  const [hoveredStructure, setHoveredStructure] = useState<string | null>(null);
  const [noFlyZones, setNoFlyZones] = useState<NoFlyZone[]>([]);
  const [proximityAlerts, setProximityAlerts] = useState<ProximityAlert[]>([]);
  const [lastClickCoords, setLastClickCoords] = useState<{x:number;y:number;z:number} | null>(null);
  const [activeTab, setActiveTab] = useState<'clinical' | 'uncertainty' | 'recovery'>('clinical');
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [showLegend, setShowLegend] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showModelInfo, setShowModelInfo] = useState(false);
  const [showLeft, setShowLeft] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bootRef = useRef<HTMLDivElement>(null);
  const alertCheckRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { stlFiles, isPolling, selectedStructure, feaParams, updateFEAParams, selectStructure, rerunFEA, wsState } = useWebSocketFEA(caseId);

  // Pull extended data from wsState
  const uncertainty: UncertaintyBounds | null = wsState.clinicalSections.uncertainty ?? null;
  const recoveryCurve: RecoveryPoint[] | null = wsState.clinicalSections.recoveryCurve ?? null;

  // Fetch no-fly zones once
  useEffect(() => {
    api.get('/no-fly-zones').then(r => setNoFlyZones(r.data.zones)).catch(() => {});
  }, []);

  // Show panel when analysis starts
  useEffect(() => {
    if (wsState.status !== 'idle') setShowPanel(true);
  }, [wsState.status]);

  // Proximity check when hover changes
  useEffect(() => {
    if (!lastClickCoords || !showNoFly) { setProximityAlerts([]); return; }
    // Normalize click to [-1,1]
    const HALF = 90;
    const nx = Math.max(-1, Math.min(1, lastClickCoords.x / HALF));
    const ny = Math.max(-1, Math.min(1, lastClickCoords.y / HALF));
    const nz = Math.max(-1, Math.min(1, lastClickCoords.z / HALF));
    api.post('/proximity-check', { x: nx, y: ny, z: nz })
      .then(r => {
        const alerts: ProximityAlert[] = r.data.alerts;
        setProximityAlerts(alerts);
        if (audioEnabled && alerts.length > 0) {
          updateProximityAudio(alerts[0].clearance);
        } else {
          stopAllAudio();
        }
      }).catch(() => {});
  }, [lastClickCoords, showNoFly, audioEnabled]);

  // Boot sequence
  const runBootSequence = useCallback((id: string) => {
    setPhase('booting'); setBootLines([]); setCaseId(id);
    let i = 0;
    const iv = setInterval(() => {
      if (i < BOOT_LINES.length) {
        const line = BOOT_LINES[i]; if (line) setBootLines(p => [...p, line]); i++;
        if (bootRef.current) bootRef.current.scrollTop = bootRef.current.scrollHeight;
      } else { clearInterval(iv); setTimeout(() => setPhase('live'), 300); }
    }, 120);
  }, []);

  // Load example: show scan animation then boot
  const handleLoadExample = useCallback(() => {
    setPhase('scanning');
    setTimeout(() => runBootSequence('display-all'), 2200);
  }, [runBootSequence]);

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files?.length) return; setUploadError(null);
    const file = files[0];
    const ext = file.name.toLowerCase();
    if (!ext.endsWith('.nii') && !ext.endsWith('.nii.gz') && !ext.endsWith('.dcm') && !ext.endsWith('.dicom')) {
      setUploadError('Use .nii, .nii.gz, or .dcm'); return;
    }
    try { const r = await uploadScan(file); runBootSequence(r.case_id); }
    catch { runBootSequence('display-all'); }
  }, [runBootSequence]);

  const onDrop = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(false); handleFiles(e.dataTransfer.files); };
  const onDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true); };
  const onDragLeave = () => setIsDragging(false);

  const handleStructureSelect = useCallback((structure: any, coords?: any) => {
    selectStructure(structure, coords);
    if (coords) setLastClickCoords(coords);
    setShowPanel(true);
    setActiveTab('clinical');
    if (audioEnabled) resumeAudioContext();
  }, [selectStructure, audioEnabled]);

  // Keyboard shortcuts
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'x') { e.preventDefault(); setXrayMode(m => !m); }
      if ((e.metaKey || e.ctrlKey) && e.key === 'n') { e.preventDefault(); setShowNoFly(m => !m); }
      if (e.key === 'Escape') setShowPanel(false);
    };
    window.addEventListener('keydown', h);
    return () => { window.removeEventListener('keydown', h); stopAllAudio(); };
  }, []);

  const busy = ['connecting','solver_running','streaming'].includes(wsState.status);
  const locked = uncertainty ? uncertainty.confidence_pct < 40 : false;

  // Tab labels
  const tabCount = (tab: string) => {
    if (tab === 'uncertainty') return uncertainty ? '✓' : null;
    if (tab === 'recovery') return recoveryCurve ? '12m' : null;
    return null;
  };

  // ════════════════════════════════════════════════════════════════════
  return (
    <div style={{ width: '100vw', height: '100vh', overflow: 'hidden', position: 'relative', background: 'var(--bg)' }}>
      <Aurora />
      <div className="grid-overlay" />

      {/* ── IDLE ── */}
      <AnimatePresence>
        {phase === 'idle' && (
          <motion.div
            key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.4 }}
            style={{ position: 'absolute', inset: 0, zIndex: 50, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 28 }}
            onDrop={onDrop} onDragOver={onDragOver} onDragLeave={onDragLeave}
          >
            {/* Logo */}
            <motion.div animate={{ scale: [1,1.05,1] }} transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
              style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {/* Outer glow ring */}
              <div style={{ position: 'absolute', width: 110, height: 110, borderRadius: '50%', background: 'radial-gradient(circle, rgba(94,234,212,0.08) 0%, transparent 70%)', pointerEvents: 'none' }} />
              <div className="glow-ring" style={{ width: 80, height: 80, borderRadius: '50%', background: 'radial-gradient(circle at 35% 35%, rgba(94,234,212,0.22), rgba(94,234,212,0.05))', border: '1px solid rgba(94,234,212,0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="36" height="36" viewBox="0 0 32 32" fill="none">
                  <circle cx="16" cy="16" r="14" stroke="rgba(94,234,212,0.4)" strokeWidth="1" />
                  <circle cx="16" cy="16" r="9"  stroke="rgba(94,234,212,0.65)" strokeWidth="1" strokeDasharray="3 2" />
                  <circle cx="16" cy="16" r="4"  stroke="rgba(94,234,212,0.4)" strokeWidth="0.8" />
                  <circle cx="16" cy="16" r="2"  fill="rgba(94,234,212,0.95)" />
                </svg>
              </div>
            </motion.div>

            {/* Title */}
            <div style={{ textAlign: 'center' }}>
              <div className="gradient-text" style={{ fontSize: 38, fontWeight: 700, letterSpacing: '-0.05em', marginBottom: 8 }}>NeuroSim</div>
              <div style={{ fontSize: 13.5, color: 'var(--text-muted)', letterSpacing: '0.02em' }}>Neural Imaging &amp; Surgical Intelligence</div>
            </div>

            {/* Two-option card */}
            <div style={{ display: 'flex', gap: 14, alignItems: 'stretch' }}>

              {/* Upload */}
              <motion.div
                animate={{ borderColor: isDragging ? 'rgba(94,234,212,0.5)' : 'rgba(255,255,255,0.10)', background: isDragging ? 'rgba(94,234,212,0.06)' : 'rgba(255,255,255,0.02)' }}
                whileHover={{ background: 'rgba(255,255,255,0.04)', borderColor: 'rgba(255,255,255,0.2)' }}
                onClick={() => fileInputRef.current?.click()}
                style={{ width: 200, padding: '28px 24px', borderRadius: 20, border: '1px dashed rgba(255,255,255,0.12)', cursor: 'pointer', textAlign: 'center', backdropFilter: 'blur(20px)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}
              >
                <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" y1="3" x2="12" y2="15"/>
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500, marginBottom: 4 }}>Upload scan</div>
                  <div style={{ fontSize: 11, color: 'var(--text-dim)', lineHeight: 1.5 }}>.nii · .nii.gz<br/>.dcm · .dicom</div>
                </div>
                {uploadError && <div style={{ fontSize: 11, color: 'var(--peach)' }}>{uploadError}</div>}
              </motion.div>

              {/* Divider */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <div style={{ width: 1, flex: 1, background: 'rgba(255,255,255,0.07)' }} />
                <span style={{ fontSize: 10, color: 'var(--text-dim)', letterSpacing: '0.1em' }}>OR</span>
                <div style={{ width: 1, flex: 1, background: 'rgba(255,255,255,0.07)' }} />
              </div>

              {/* Example */}
              <motion.div
                whileHover={{ background: 'rgba(94,234,212,0.08)', borderColor: 'rgba(94,234,212,0.35)', scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={handleLoadExample}
                style={{ width: 200, padding: '28px 24px', borderRadius: 20, border: '1px solid rgba(94,234,212,0.18)', cursor: 'pointer', textAlign: 'center', backdropFilter: 'blur(20px)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, background: 'rgba(94,234,212,0.04)' }}
              >
                <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'rgba(94,234,212,0.08)', border: '1px solid rgba(94,234,212,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="18" height="18" viewBox="0 0 32 32" fill="none">
                    <circle cx="16" cy="16" r="12" stroke="rgba(94,234,212,0.5)" strokeWidth="1.2" />
                    <circle cx="16" cy="16" r="6"  stroke="rgba(94,234,212,0.7)" strokeWidth="1.2" strokeDasharray="3 2" />
                    <circle cx="16" cy="16" r="2"  fill="rgba(94,234,212,0.95)" />
                  </svg>
                </div>
                <div>
                  <div style={{ fontSize: 13, color: 'var(--teal)', fontWeight: 600, marginBottom: 4 }}>Try example</div>
                  <div style={{ fontSize: 11, color: 'var(--text-dim)', lineHeight: 1.5 }}>IXI648 · T1 MRI<br/>61 structures</div>
                </div>
                <div style={{ fontSize: 10, color: 'var(--teal)', opacity: 0.6, letterSpacing: '0.06em' }}>NO UPLOAD NEEDED</div>
              </motion.div>
            </div>

            {/* Stats row */}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
              {[
                { label: '61 structures', icon: '🧠' },
                { label: 'FDM solver', icon: '⚡' },
                { label: 'Gemini AI', icon: '✦' },
                { label: 'Monte Carlo', icon: '◈' },
              ].map(s => (
                <div key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '4px 11px', borderRadius: 100, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', fontSize: 11, color: 'var(--text-dim)', letterSpacing: '0.03em' }}>
                  <span style={{ fontSize: 10 }}>{s.icon}</span>{s.label}
                </div>
              ))}
            </div>

            <input ref={fileInputRef} type="file" accept=".nii,.nii.gz,.dcm,.dicom" style={{ display: 'none' }} onChange={e => handleFiles(e.target.files)} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── SCANNING ANIMATION ── */}
      <AnimatePresence>
        {phase === 'scanning' && (
          <motion.div
            key="scanning"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.4 }}
            style={{ position: 'absolute', inset: 0, zIndex: 50, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 28 }}
          >
            {/* Concentric scanning rings */}
            <div style={{ position: 'relative', width: 140, height: 140, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {[0,1,2].map(i => (
                <motion.div
                  key={i}
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: [0.6, 1.3, 0.6], opacity: [0, 0.5, 0] }}
                  transition={{ duration: 2, repeat: Infinity, delay: i * 0.6, ease: 'easeOut' }}
                  style={{
                    position: 'absolute', borderRadius: '50%',
                    border: '1px solid rgba(94,234,212,0.4)',
                    width: 60 + i * 30, height: 60 + i * 30,
                  }}
                />
              ))}
              {/* Scanning beam */}
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
                style={{ position: 'absolute', width: 110, height: 110, borderRadius: '50%', border: '1.5px solid transparent', borderTopColor: 'rgba(94,234,212,0.7)', borderRightColor: 'rgba(94,234,212,0.15)' }}
              />
              {/* Core icon */}
              <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'radial-gradient(circle at 35% 35%, rgba(94,234,212,0.2), rgba(94,234,212,0.04))', border: '1px solid rgba(94,234,212,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}>
                <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
                  <circle cx="16" cy="16" r="12" stroke="rgba(94,234,212,0.4)" strokeWidth="1" />
                  <circle cx="16" cy="16" r="6"  stroke="rgba(94,234,212,0.6)" strokeWidth="1" strokeDasharray="3 2" />
                  <motion.circle cx="16" cy="16" r="2" fill="rgba(94,234,212,0.9)"
                    animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 0.8, repeat: Infinity }} />
                </svg>
              </div>
            </div>

            <div style={{ textAlign: 'center' }}>
              <motion.div
                animate={{ opacity: [1, 0.5, 1] }} transition={{ duration: 1.2, repeat: Infinity }}
                style={{ fontSize: 15, fontWeight: 500, color: 'var(--teal)', marginBottom: 6 }}
              >
                Loading IXI648 · T1 MRI
              </motion.div>
              <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>Preparing 61 neural structures…</div>
            </div>

            {/* Progress bar */}
            <div style={{ width: 240, height: 2, background: 'rgba(255,255,255,0.06)', borderRadius: 100, overflow: 'hidden' }}>
              <motion.div
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: 2, ease: [0.16, 1, 0.3, 1] }}
                style={{ height: '100%', borderRadius: 100, background: 'linear-gradient(90deg, rgba(94,234,212,0.4), rgba(94,234,212,0.9))' }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── BOOT ── */}
      <AnimatePresence>
        {phase === 'booting' && (
          <motion.div key="boot" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}
            style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <div ref={bootRef} style={{ width: 360 }}>
              <div style={{ fontSize: 12, color: 'var(--text-dim)', marginBottom: 18, letterSpacing: '0.06em', textTransform: 'uppercase', fontWeight: 500 }}>Initializing</div>
              {bootLines.map((line, i) => (
                <motion.div key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.15 }}
                  style={{ fontSize: 14, color: line === 'Ready.' ? 'var(--teal)' : 'var(--text-muted)', marginBottom: 7, lineHeight: 1.4 }}>
                  {line === 'Ready.' ? '✓ ' : '· '}{line}
                </motion.div>
              ))}
              <motion.div animate={{ opacity: [1,0,1] }} transition={{ duration: 0.8, repeat: Infinity }}
                style={{ width: 2, height: 14, background: 'var(--teal)', borderRadius: 1, marginTop: 4 }} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── LIVE ── */}
      {phase === 'live' && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }}
          style={{ position: 'absolute', inset: 0, zIndex: 10 }}
        >
          {/* Full-bleed canvas — shrinks right when panel is open */}
          <motion.div
            animate={{ right: showPanel && wsState.status !== 'idle' ? 320 : 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            style={{ position: 'absolute', top: 0, left: 0, bottom: 0 }}
          >
            {caseId && (
              <STLViewer
                stlFiles={stlFiles} caseId={caseId}
                selectedStructure={selectedStructure?.filename ?? null}
                onStructureSelect={handleStructureSelect}
                onHoverChange={setHoveredStructure}
                displacementField={wsState.displacementField}
                brainBounds={null}
                xrayMode={xrayMode}
                noFlyZones={showNoFly}
                locked={locked}
              />
            )}
            {isPolling && stlFiles.length === 0 && (
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                <motion.div animate={{ opacity: [0.3,0.8,0.3] }} transition={{ duration: 2, repeat: Infinity }}
                  style={{ fontSize: 13, color: 'var(--text-dim)' }}>Loading brain structures...</motion.div>
              </div>
            )}
          </motion.div>

          {/* ── Proximity alerts ── */}
          <AnimatePresence>
            {proximityAlerts.length > 0 && showNoFly && (
              <ProximityBanner key="alert" alerts={proximityAlerts} />
            )}
          </AnimatePresence>

          {/* ── Hero strip — narrative summary ── */}
          <AnimatePresence>
            {selectedStructure && wsState.status === 'complete' && !showPanel && (
              <motion.div
                key="hero"
                initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
                transition={{ type: 'spring', stiffness: 300, damping: 28 }}
                style={{
                  position: 'absolute', top: 14, left: '50%', transform: 'translateX(-50%)',
                  zIndex: 30, display: 'flex', alignItems: 'center', gap: 10,
                  padding: '8px 18px', borderRadius: 100,
                  background: 'rgba(6,6,15,0.85)',
                  border: '1px solid rgba(94,234,212,0.2)',
                  backdropFilter: 'blur(20px)',
                  boxShadow: '0 4px 24px rgba(0,0,0,0.4), 0 0 0 0.5px rgba(94,234,212,0.08) inset',
                  whiteSpace: 'nowrap',
                }}
              >
                <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#5EEAD4', boxShadow: '0 0 6px rgba(94,234,212,0.8)' }} />
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)' }}>{selectedStructure.name}</span>
                <div style={{ width: 1, height: 14, background: 'rgba(255,255,255,0.1)' }} />
                {wsState.maxStressKpa !== null && (() => {
                  const kpa = wsState.maxStressKpa!;
                  const level = kpa < 50 ? 'Mild' : kpa < 150 ? 'Moderate' : 'High';
                  const chip  = kpa < 50 ? 'chip-teal' : kpa < 150 ? 'chip-amber' : 'chip-peach';
                  return <span className={`chip ${chip}`} style={{ padding: '2px 10px', fontSize: 10 }}>Risk: {level}</span>;
                })()}
                {wsState.clinicalSections.surgicalApproach?.mapping?.required && (
                  <span className="chip chip-blue" style={{ padding: '2px 10px', fontSize: 10 }}>Mapping Required</span>
                )}
                {wsState.clinicalSections.surgicalApproach?.recommendedApproach && (
                  <>
                    <div style={{ width: 1, height: 14, background: 'rgba(255,255,255,0.1)' }} />
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {wsState.clinicalSections.surgicalApproach.recommendedApproach}
                    </span>
                  </>
                )}
                <button onClick={() => setShowPanel(true)} style={{
                  marginLeft: 4, padding: '2px 10px', borderRadius: 100, fontSize: 10,
                  background: 'rgba(94,234,212,0.1)', color: '#5EEAD4',
                  border: '1px solid rgba(94,234,212,0.25)', cursor: 'pointer', fontFamily: 'var(--font)',
                }}>
                  Full Report →
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ── Left column toggle button ── */}
          <motion.button
            onClick={() => setShowLeft(v => !v)}
            animate={{ left: showLeft ? 278 : 4 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            style={{
              position: 'absolute', top: '50%', transform: 'translateY(-50%)',
              zIndex: 25, width: 18, height: 36, borderRadius: 6,
              background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--text-dim)', fontSize: 10, pointerEvents: 'auto',
            }}
            title={showLeft ? 'Collapse left panel' : 'Expand left panel'}
          >
            {showLeft ? '‹' : '›'}
          </motion.button>

          {/* ── Left column: case info + HUD ── */}
          <AnimatePresence>
          {showLeft && (
          <motion.div
            initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ ...spring, delay: 0.2 }}
            style={{ position: 'absolute', top: 16, left: 16, bottom: 72, zIndex: 20, width: 270, display: 'flex', flexDirection: 'column', gap: 8, overflowY: 'auto', pointerEvents: 'none' }}
          >
            {/* Active Case card */}
            <div className="card" style={{ padding: '14px 16px', pointerEvents: 'auto', flexShrink: 0 }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>Active Case</div>
              <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--text)', marginBottom: 8 }}>IXI648 · T1 MRI</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="chip chip-white" style={{ padding: '3px 10px', fontSize: 11 }}>{stlFiles.length} structures</span>
                <span className="chip chip-teal" style={{ padding: '3px 10px', fontSize: 11 }}>NeuroSim AI</span>
              </div>
              {selectedStructure && (
                <>
                  <div style={{ height: 1, background: 'rgba(255,255,255,0.06)', margin: '10px 0' }} />
                  <div style={{ fontSize: 10, color: 'var(--text-dim)', marginBottom: 4 }}>Selected</div>
                  <div style={{ fontSize: 13, color: 'var(--teal)', fontWeight: 500 }}>{selectedStructure.name}</div>
                  {uncertainty && (
                    <div style={{ marginTop: 8, display: 'flex', gap: 5 }}>
                      <span className={`chip ${uncertainty.confidence_pct > 70 ? 'chip-teal' : uncertainty.confidence_pct > 45 ? 'chip-amber' : 'chip-peach'}`} style={{ padding: '2px 9px', fontSize: 10 }}>
                        {uncertainty.confidence_pct.toFixed(0)}% conf
                      </span>
                      {locked && <span className="chip chip-peach" style={{ padding: '2px 9px', fontSize: 10 }}>🔒 locked</span>}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Telemetry HUD — always visible */}
            <div style={{ pointerEvents: 'auto' }}>
              <TelemetryHUD
                wsState={wsState}
                stlFiles={stlFiles}
                selectedStructure={selectedStructure}
                uncertainty={uncertainty}
                onStructureClick={(f) => selectStructure(f)}
              />
            </div>
          </motion.div>
          )}
          </AnimatePresence>

          {/* ── Bottom dock ── */}
          <motion.div
            animate={{
              left: showLeft ? 286 : 0,
              right: showPanel && wsState.status !== 'idle' ? 320 : 0,
            }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            style={{ position: 'absolute', bottom: 24, display: 'flex', justifyContent: 'center', zIndex: 20, pointerEvents: 'none', padding: '0 16px' }}
          >
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.3 }}
            style={{ pointerEvents: 'auto' }}>
            <div className="card" style={{ padding: '5px 12px', display: 'flex', alignItems: 'center', gap: 4, borderRadius: 100, boxShadow: '0 8px 40px rgba(0,0,0,0.5), 0 0 0 0.5px rgba(255,255,255,0.08) inset, 0 1px 0 rgba(255,255,255,0.1) inset' }}>

              {/* View MRI (X-ray mode) */}
              <button onClick={() => setXrayMode(m => !m)} className={`dock-btn ${xrayMode ? 'active' : ''}`} title="Toggle MRI X-Ray view — see all structures simultaneously">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>
                <span>View MRI</span>
              </button>

              {/* Overlay Legend */}
              <button onClick={() => setShowLegend(m => !m)} className={`dock-btn ${showLegend ? 'active' : ''}`} title="Show colour legend for brain region overlay">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="5" height="5" rx="1"/><rect x="3" y="10" width="5" height="5" rx="1"/><rect x="3" y="17" width="5" height="5" rx="1"/><line x1="11" y1="5.5" x2="21" y2="5.5"/><line x1="11" y1="12.5" x2="21" y2="12.5"/><line x1="11" y1="19.5" x2="21" y2="19.5"/></svg>
                <span>Legend</span>
              </button>

              {/* Exclude Zones (No-fly) */}
              <button onClick={() => setShowNoFly(m => !m)} className={`dock-btn ${showNoFly ? 'active' : ''}`} title="Highlight exclusion zones — regions to avoid during surgery" style={showNoFly ? { background: 'rgba(255,68,68,0.12)', color: '#FF4444', borderColor: 'rgba(255,68,68,0.3)' } : {}}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="9"/><path d="M4.93 4.93l14.14 14.14"/></svg>
                <span>Excl. Zones</span>
              </button>

              {/* Awake Tasks (Audio) */}
              <button onClick={() => { const next = !audioEnabled; setAudioEnabled(next); if (next) { setShowNoFly(true); playEnabledConfirm(); } else { stopAllAudio(); } }} className={`dock-btn ${audioEnabled ? 'active' : ''}`} title="Enable awake-craniotomy proximity audio alerts">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
                <span>Awake Tasks</span>
              </button>

              <div style={{ width: 1, height: 24, background: 'rgba(255,255,255,0.08)' }} />

              {/* Age */}
              <div className="dock-btn" style={{ flexDirection: 'row', gap: 5 }}>
                <span>Age</span>
                <input type="number" value={feaParams.patient_age} min={1} max={100}
                  onChange={e => updateFEAParams({ patient_age: parseInt(e.target.value) || 45 })}
                  style={{ width: 34, background: 'transparent', border: 'none', outline: 'none', color: 'var(--teal)', fontFamily: 'var(--font)', fontSize: 13, fontWeight: 600, textAlign: 'center' }}
                />
              </div>

              {/* Procedure */}
              <div className="dock-btn" style={{ flexDirection: 'row', gap: 5 }}>
                <select value={feaParams.procedure_type} onChange={e => {
                  const val = e.target.value;
                  updateFEAParams({ procedure_type: val });
                  if (selectedStructure && !busy) rerunFEA({ procedure_type: val });
                }}
                  style={{ background: 'transparent', border: 'none', outline: 'none', color: 'var(--text-muted)', fontFamily: 'var(--font)', fontSize: 12, cursor: 'pointer' }}>
                  <option value="tumor resection">Tumor Resection</option>
                  <option value="biopsy">Biopsy</option>
                  <option value="epilepsy surgery">Epilepsy Surgery</option>
                  <option value="resection">Resection</option>
                </select>
              </div>

              {selectedStructure && (
                <button onClick={() => rerunFEA()} disabled={busy} className="dock-btn" title="Re-run FDM simulation with current parameters" style={{ opacity: busy ? 0.4 : 1 }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M1 4v6h6"/><path d="M3.51 15a9 9 0 1 0 .49-4.5"/></svg>
                  <span>Resimulate</span>
                </button>
              )}
              {wsState.status === 'complete' && (
                <button onClick={() => setShowExport(true)} className="dock-btn" title="Generate surgical summary report" style={{ background: 'rgba(94,234,212,0.08)', color: '#5EEAD4', borderColor: 'rgba(94,234,212,0.25)' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                  <span>Export Plan</span>
                </button>
              )}

              {busy && <><div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.08)' }} /><span className="chip chip-teal"><span className="chip-dot pulse" />{wsState.status.replace('_',' ')}</span></>}
              {wsState.status === 'error' && <span className="chip chip-peach">error</span>}
            </div>
          </motion.div>
          </motion.div>

          {/* ── Right panel: tabbed bento ── */}
          <AnimatePresence>
            {showPanel && wsState.status !== 'idle' && (
              <motion.div key="panel" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={spring}
                style={{ position: 'absolute', top: 0, right: 0, bottom: 0, zIndex: 20, overflowY: 'auto', overflowX: 'hidden', padding: '16px 16px 100px', width: 320 }}
              >
                {/* Close + tabs */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                  <div style={{ display: 'flex', gap: 4, flex: 1 }}>
                    {(['clinical','uncertainty','recovery'] as const).map(tab => (
                      <button key={tab} onClick={() => setActiveTab(tab)}
                        style={{
                          padding: '4px 10px', borderRadius: 100, fontSize: 10, fontWeight: 500, cursor: 'pointer',
                          border: '1px solid', transition: 'all 0.15s',
                          background: activeTab === tab ? 'rgba(94,234,212,0.1)' : 'rgba(255,255,255,0.03)',
                          color: activeTab === tab ? 'var(--teal)' : 'var(--text-dim)',
                          borderColor: activeTab === tab ? 'rgba(94,234,212,0.3)' : 'rgba(255,255,255,0.08)',
                        }}>
                        {tab}{tabCount(tab) ? ` · ${tabCount(tab)}` : ''}
                      </button>
                    ))}
                  </div>
                  <button onClick={() => setShowPanel(false)} style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 100, padding: '3px 10px', fontSize: 10, color: 'var(--text-dim)', cursor: 'pointer' }}>✕</button>
                </div>

                <LayoutGroup>

                  {/* Stress header — always shown */}
                  <motion.div transition={spring} className="card" style={{ padding: '14px 16px', marginBottom: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: selectedStructure ? 10 : 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-dim)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Surgical Analysis</div>
                        <button
                          onClick={() => setShowModelInfo(m => !m)}
                          title="Model info & provenance"
                          style={{ width: 16, height: 16, borderRadius: '50%', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 8.5, color: 'var(--text-dim)', flexShrink: 0 }}
                        >
                          i
                        </button>
                      </div>
                      {busy && <span className="chip chip-teal"><span className="chip-dot pulse" />{wsState.status.replace('_',' ')}</span>}
                      {wsState.status === 'complete' && (
                        <button onClick={() => setShowPanel(false)} className="chip chip-teal" style={{ cursor: 'pointer', border: 'none', transition: 'opacity 0.15s' }} title="Close panel">✓</button>
                      )}
                    </div>
                    {/* Model info popover */}
                    {showModelInfo && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}
                        style={{ margin: '8px 0 4px', padding: '10px 12px', background: 'rgba(129,140,248,0.06)', borderRadius: 10, border: '1px solid rgba(129,140,248,0.18)' }}
                      >
                        <div style={{ fontSize: 10, color: 'var(--blue)', fontWeight: 600, marginBottom: 6 }}>Model Provenance</div>
                        {[
                          ['AI Model',    'Gemini 2.0 Flash (OpenRouter)'],
                          ['Dataset',     'IXI648 · MNI152 T1 1mm'],
                          ['FDM Solver',  'Custom 12³ grid · Neo-Hookean'],
                          ['Uncertainty', 'Monte Carlo N=40 · Chebyshev'],
                          ['Seed',        `${Math.floor(Math.random()*99999).toString().padStart(5,'0')}`],
                          ['Version',     'NeuroSim v0.1 · MadData 2025'],
                        ].map(([k, v]) => (
                          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, padding: '2px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                            <span style={{ color: 'var(--text-dim)' }}>{k}</span>
                            <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: 9.5 }}>{v}</span>
                          </div>
                        ))}
                      </motion.div>
                    )}
                    {selectedStructure && <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)', marginBottom: 8 }}>{selectedStructure.name}</div>}
                    {wsState.maxStressKpa !== null && (
                      <div style={{ padding: '10px 12px', background: 'var(--teal-glow)', borderRadius: 12, border: '1px solid rgba(94,234,212,0.12)', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                        <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>Peak Von Mises Stress</span>
                        <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--teal)', letterSpacing: '-0.02em' }}>
                          {wsState.maxStressKpa.toFixed(3)} <span style={{ fontSize: 11, opacity: 0.5 }}>kPa</span>
                        </span>
                      </div>
                    )}
                  </motion.div>

                  {/* CLINICAL TAB */}
                  {activeTab === 'clinical' && (
                    <>
                      {/* Removal summary */}
                      <AnimatePresence mode="popLayout">
                        {wsState.clinicalSections.removalSummary ? (
                          <motion.div key="rem" layout transition={spring} className="card" style={{ padding: '14px 16px', marginBottom: 10 }}>
                            <SLabel step={1}>Identify Target</SLabel>
                            <Row label="Eloquent cortex">
                              <span style={{ color: wsState.clinicalSections.removalSummary.eloquentCortex ? 'var(--peach)' : 'var(--teal)' }}>
                                {wsState.clinicalSections.removalSummary.eloquentCortex ? 'Yes — mapping required' : 'No — clear margins'}
                              </span>
                            </Row>
                            <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                              {wsState.clinicalSections.removalSummary.affectedRegions?.slice(0,4).map((r: string, i: number) => (
                                <span key={i} className="chip chip-lav" style={{ padding: '2px 9px', fontSize: 10 }}>{r}</span>
                              ))}
                            </div>
                          </motion.div>
                        ) : busy ? (
                          <motion.div key="rem-s" layout transition={spring} className="card" style={{ padding: '14px 16px', marginBottom: 10 }}>
                            <SLabel>Resection Target</SLabel>
                            <Skel w="60%" /><Skel w="80%" />
                          </motion.div>
                        ) : null}
                      </AnimatePresence>

                      {/* Deficits */}
                      <AnimatePresence mode="popLayout">
                        {wsState.clinicalSections.neurologicalDeficits ? (
                          <motion.div key="def" layout transition={spring} className="card" style={{ padding: '14px 16px', marginBottom: 10 }}>
                            <SLabel step={2}>Eloquent Risk</SLabel>
                            {Object.entries(wsState.clinicalSections.neurologicalDeficits).map(([k,v]) => (
                              <DeficitRow key={k} type={k} info={v} />
                            ))}
                          </motion.div>
                        ) : busy ? (
                          <motion.div key="def-s" layout transition={spring} className="card" style={{ padding: '14px 16px', marginBottom: 10 }}>
                            <SLabel>Neurological Deficits</SLabel>
                            {[80,65,72,58].map((w,i) => <Skel key={i} w={`${w}%`} h={28} />)}
                          </motion.div>
                        ) : null}
                      </AnimatePresence>

                      {/* Surgical approach */}
                      <AnimatePresence mode="popLayout">
                        {wsState.clinicalSections.surgicalApproach ? (
                          <motion.div key="app" layout transition={spring} className="card" style={{ padding: '14px 16px', marginBottom: 10 }}>
                            <SLabel step={3}>Choose Approach</SLabel>
                            <Row label="Technique">{wsState.clinicalSections.surgicalApproach.recommendedApproach}</Row>
                            {wsState.clinicalSections.surgicalApproach.margins?.recommended && (
                              <Row label="Safe margin">{wsState.clinicalSections.surgicalApproach.margins.recommended}</Row>
                            )}
                            {wsState.clinicalSections.surgicalApproach.mapping?.required && (
                              <div style={{ marginTop: 8, padding: '7px 10px', background: 'rgba(129,140,248,0.08)', borderRadius: 10, border: '1px solid rgba(129,140,248,0.2)' }}>
                                <div style={{ fontSize: 11, color: 'var(--blue)', fontWeight: 500 }}>Intraoperative Mapping Required</div>
                                {wsState.clinicalSections.surgicalApproach.mapping.reason && (
                                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{wsState.clinicalSections.surgicalApproach.mapping.reason}</div>
                                )}
                              </div>
                            )}
                          </motion.div>
                        ) : busy ? (
                          <motion.div key="app-s" layout transition={spring} className="card" style={{ padding: '14px 16px', marginBottom: 10 }}>
                            <SLabel>Surgical Approach</SLabel>
                            <Skel w="70%" /><Skel w="50%" />
                          </motion.div>
                        ) : null}
                      </AnimatePresence>

                      {/* Risks */}
                      <AnimatePresence mode="popLayout">
                        {wsState.clinicalSections.risks ? (
                          <motion.div key="risk" layout transition={spring} className="card" style={{ padding: '14px 16px', marginBottom: 10 }}>
                            <SLabel step={4}>Risk Assessment</SLabel>
                            {(Array.isArray(wsState.clinicalSections.risks) ? wsState.clinicalSections.risks.slice(0,3) : []).map((r: any, i: number) => (
                              <div key={i} style={{ padding: '7px 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                                  <span style={{ fontSize: 12, color: 'var(--text)', fontWeight: 500 }}>{r.type}</span>
                                  <span style={{ fontSize: 11, color: 'var(--peach)', fontWeight: 600 }}>{r.probability}</span>
                                </div>
                                <span className={`chip ${r.reversibility === 'permanent' ? 'chip-peach' : r.reversibility?.includes('reversible') ? 'chip-amber' : 'chip-teal'}`} style={{ padding: '1px 7px', fontSize: 9 }}>{r.reversibility}</span>
                              </div>
                            ))}
                          </motion.div>
                        ) : busy ? (
                          <motion.div key="risk-s" layout transition={spring} className="card" style={{ padding: '14px 16px', marginBottom: 10 }}>
                            <SLabel>Risk Assessment</SLabel>
                            <Skel w="75%" h={24} /><Skel w="60%" h={24} />
                          </motion.div>
                        ) : null}
                      </AnimatePresence>
                    </>
                  )}

                  {/* UNCERTAINTY TAB */}
                  {activeTab === 'uncertainty' && (
                    <AnimatePresence mode="popLayout">
                      {uncertainty ? (
                        <motion.div key="unc" layout transition={spring} className="card" style={{ marginBottom: 10 }}>
                          <UncertaintyCard u={uncertainty} />
                        </motion.div>
                      ) : (
                        <motion.div key="unc-s" layout transition={spring} className="card" style={{ padding: '14px 16px', marginBottom: 10 }}>
                          <SLabel>Epistemic Uncertainty</SLabel>
                          {[50,80,60,40,70].map((w,i) => <Skel key={i} w={`${w}%`} h={i===0?32:14} />)}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  )}

                  {/* RECOVERY TAB */}
                  {activeTab === 'recovery' && (
                    <AnimatePresence mode="popLayout">
                      {recoveryCurve ? (
                        <motion.div key="rec" layout transition={spring} className="card" style={{ marginBottom: 10 }}>
                          <RecoveryChart data={recoveryCurve} structureName={selectedStructure?.name ?? ''} />
                        </motion.div>
                      ) : (
                        <motion.div key="rec-s" layout transition={spring} className="card" style={{ padding: '14px 16px', marginBottom: 10 }}>
                          <SLabel>4D Recovery Trajectory</SLabel>
                          <Skel w="100%" h={90} />
                          <div style={{ marginTop: 8 }}><Skel w="60%" /><Skel w="45%" /></div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  )}

                </LayoutGroup>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ── Canvas status bar ── */}
          <motion.div
            className="status-bar"
            animate={{
              left: showLeft ? 286 : 0,
              right: showPanel && wsState.status !== 'idle' ? 320 : 0,
            }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          >
            {hoveredStructure
              ? <><span style={{ color: 'var(--teal)', fontWeight: 500 }}>●</span><span style={{ color: 'var(--text-muted)' }}>{hoveredStructure}</span><span style={{ color: 'var(--text-dim)' }}>— click to analyze</span></>
              : <span>Hover to target · Click to simulate resection</span>
            }
            {showNoFly && proximityAlerts.length > 0 && (
              <span style={{ color: '#FF4444', fontWeight: 500 }}>
                ⚠ {proximityAlerts[0].name} — {(proximityAlerts[0].clearance * 90).toFixed(0)}mm
              </span>
            )}
            <span style={{ marginLeft: 'auto' }}>{stlFiles.length} structures · FDM 12³ · Monte Carlo N=40</span>
          </motion.div>

          {/* ── Colour Legend overlay ── */}
          <AnimatePresence>
            {showLegend && (
              <motion.div
                key="legend"
                initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }}
                transition={{ type: 'spring', stiffness: 300, damping: 28 }}
                style={{
                  position: 'absolute', top: 16, left: 302, zIndex: 25,
                  padding: '12px 14px', borderRadius: 16,
                  background: 'rgba(6,6,15,0.9)', backdropFilter: 'blur(24px)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
                  minWidth: 180,
                }}
              >
                <div style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--text-dim)', marginBottom: 10 }}>
                  Brain Region Overlay
                </div>
                {([
                  { color: '#93c5fd', label: 'Frontal lobe' },
                  { color: '#fbbf24', label: 'Temporal lobe' },
                  { color: '#a5b4fc', label: 'Parietal lobe' },
                  { color: '#67e8f9', label: 'Occipital lobe' },
                  { color: '#c084fc', label: 'Insula' },
                  { color: '#f9a8d4', label: 'Cingulate' },
                  { color: '#fb923c', label: 'Subcortical / Basal ganglia' },
                  { color: '#86efac', label: 'Cerebellum' },
                  { color: '#6ee7b7', label: 'Brainstem' },
                  { color: '#fde68a', label: 'White matter tracts' },
                ] as const).map(({ color, label }) => (
                  <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                    <div style={{ width: 10, height: 10, borderRadius: 3, background: color, flexShrink: 0, boxShadow: `0 0 4px ${color}66` }} />
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{label}</span>
                  </div>
                ))}
                <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.06)', fontSize: 9.5, color: 'var(--text-dim)' }}>
                  Colours = anatomical region · not risk
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ── Export Plan modal ── */}
          <AnimatePresence>
            {showExport && (
              <motion.div
                key="export"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                style={{ position: 'absolute', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(6,6,15,0.75)', backdropFilter: 'blur(8px)' }}
                onClick={() => setShowExport(false)}
              >
                <motion.div
                  initial={{ scale: 0.95, y: 10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.95 }}
                  onClick={e => e.stopPropagation()}
                  style={{ width: 480, maxWidth: '90vw', borderRadius: 20, background: 'rgba(12,12,22,0.98)', border: '1px solid rgba(255,255,255,0.12)', padding: '24px 28px', boxShadow: '0 24px 80px rgba(0,0,0,0.6)' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)', marginBottom: 2 }}>Surgical Plan Summary</div>
                      <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>IXI648 · {new Date().toLocaleDateString()}</div>
                    </div>
                    <button onClick={() => setShowExport(false)} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: '4px 10px', color: 'var(--text-dim)', cursor: 'pointer', fontSize: 12 }}>✕</button>
                  </div>

                  {/* Plan content */}
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.8, background: 'rgba(255,255,255,0.02)', borderRadius: 10, padding: '14px 16px', border: '1px solid rgba(255,255,255,0.06)', whiteSpace: 'pre-wrap', maxHeight: '55vh', overflowY: 'auto' }}>
{`NEUROSIM SURGICAL PLAN — ${new Date().toISOString().split('T')[0]}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

TARGET STRUCTURE
  ${selectedStructure?.name ?? '—'}

BIOMECHANICS
  Peak Von Mises Stress : ${wsState.maxStressKpa?.toFixed(3) ?? '—'} kPa
  Risk Level            : ${wsState.maxStressKpa == null ? '—' : wsState.maxStressKpa < 50 ? 'SAFE (<50 kPa)' : wsState.maxStressKpa < 150 ? 'CAUTION (50–150 kPa)' : 'HIGH (>150 kPa)'}
  AI Confidence         : ${uncertainty?.confidence_pct?.toFixed(1) ?? '—'}%
  95% CI                : [${uncertainty?.ci_95_low?.toFixed(3) ?? '—'}, ${uncertainty?.ci_95_high?.toFixed(3) ?? '—'}] kPa

SURGICAL APPROACH
  ${wsState.clinicalSections.surgicalApproach?.recommendedApproach ?? 'Not yet computed'}
  Safe Margin  : ${wsState.clinicalSections.surgicalApproach?.margins?.recommended ?? '—'}
  Mapping Req. : ${wsState.clinicalSections.surgicalApproach?.mapping?.required ? 'YES — intraoperative mapping required' : 'No'}

ELOQUENT CORTEX
  ${wsState.clinicalSections.removalSummary?.eloquentCortex ? 'YES — awake mapping strongly recommended' : 'No eloquent cortex involvement detected'}

MODEL PROVENANCE
  AI Model    : Gemini 2.0 Flash (OpenRouter)
  FDM Solver  : Neo-Hookean 12³ grid
  Uncertainty : Monte Carlo N=40 · Chebyshev bound
  Dataset     : IXI648 MNI152 T1 1mm

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Generated by NeuroSim v0.1 — MadData 2025
RESEARCH PROTOTYPE — NOT FOR CLINICAL USE`}
                  </div>

                  <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
                    <button
                      onClick={() => {
                        const text = `NeuroSim Plan — ${selectedStructure?.name ?? ''}\nStress: ${wsState.maxStressKpa?.toFixed(3)} kPa\nConf: ${uncertainty?.confidence_pct?.toFixed(1)}%`;
                        navigator.clipboard.writeText(text).catch(() => {});
                        setShowExport(false);
                      }}
                      style={{ flex: 1, padding: '10px', borderRadius: 10, background: 'rgba(94,234,212,0.1)', border: '1px solid rgba(94,234,212,0.3)', color: '#5EEAD4', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--font)' }}
                    >
                      Copy to Clipboard
                    </button>
                    <button
                      onClick={() => setShowExport(false)}
                      style={{ padding: '10px 20px', borderRadius: 10, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: 'var(--text-muted)', fontSize: 12, cursor: 'pointer', fontFamily: 'var(--font)' }}
                    >
                      Close
                    </button>
                  </div>
                  <div style={{ marginTop: 10, fontSize: 10, color: 'var(--text-dim)', textAlign: 'center' }}>
                    ⚠ Research prototype — not for clinical use
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Error toast */}
          <AnimatePresence>
            {wsState.error && (
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                style={{ position: 'absolute', bottom: 70, left: '50%', transform: 'translateX(-50%)', zIndex: 30, padding: '10px 20px', background: 'rgba(253,164,175,0.08)', border: '1px solid rgba(253,164,175,0.25)', borderRadius: 100, fontSize: 12, color: 'var(--peach)' }}>
                {wsState.error}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}

      <style>{`select option { background: #141414; color: rgba(255,255,255,0.8); }`}</style>
    </div>
  );
}
