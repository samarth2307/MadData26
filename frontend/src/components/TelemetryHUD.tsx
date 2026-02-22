import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type { WSFEAState, STLFileInfo, UncertaintyBounds } from '../types';

interface TelemetryHUDProps {
  wsState: WSFEAState;
  stlFiles: STLFileInfo[];
  selectedStructure: STLFileInfo | null;
  uncertainty: UncertaintyBounds | null;
  onStructureClick: (structure: STLFileInfo) => void;
}

// ── Region color mapping ──────────────────────────────────────────────────────
function getRegionColor(name: string): string {
  const n = name.toLowerCase();
  if (/cerebellum|cerebellar/.test(n))                                              return '#86efac';
  if (/brainstem|midbrain|pons|medulla|colliculus/.test(n))                         return '#6ee7b7';
  if (/insula/.test(n))                                                             return '#c084fc';
  if (/cingulate|cingulum/.test(n))                                                 return '#f9a8d4';
  if (/occipital|cuneus|lingual|calcarine/.test(n))                                 return '#67e8f9';
  if (/temporal|hippocampus|parahippocampal|entorhinal|fusiform|amygdala/.test(n)) return '#fbbf24';
  if (/parietal|angular|supramarginal|postcentral|precuneus/.test(n))               return '#a5b4fc';
  if (/frontal|precentral|orbital|broca/.test(n))                                  return '#93c5fd';
  if (/caudate|putamen|pallidum|thalamus|subthalamic|globus/.test(n))               return '#fb923c';
  if (/corpus callosum|capsule/.test(n))                                            return '#fde68a';
  return 'rgba(255,255,255,0.4)';
}

function getRegionGroup(name: string): string {
  const n = name.toLowerCase();
  if (/frontal|precentral|orbital|broca/.test(n))                                  return 'Frontal';
  if (/temporal|hippocampus|parahippocampal|entorhinal|fusiform|amygdala/.test(n)) return 'Temporal';
  if (/parietal|angular|supramarginal|postcentral|precuneus/.test(n))               return 'Parietal';
  if (/occipital|cuneus|lingual|calcarine/.test(n))                                 return 'Occipital';
  if (/caudate|putamen|pallidum|thalamus|subthalamic|globus/.test(n))               return 'Subcortical';
  if (/cerebellum|cerebellar/.test(n))                                              return 'Cerebellum';
  if (/cingulate|cingulum/.test(n))                                                 return 'Cingulate';
  if (/insula/.test(n))                                                             return 'Insula';
  if (/brainstem|midbrain|pons|medulla|colliculus/.test(n))                         return 'Brainstem';
  if (/corpus callosum|capsule/.test(n))                                            return 'White Matter';
  return 'Other';
}

const FILTER_CHIPS = ['All', 'Frontal', 'Temporal', 'Parietal', 'Occipital', 'Subcortical', 'Cerebellum'];

// ── Primary safety metric with threshold bar ──────────────────────────────────
function PrimaryMetric({ kpa, isBusy }: { kpa: number | null; isBusy: boolean }) {
  const level = kpa === null ? null : kpa < 50 ? 'safe' : kpa < 150 ? 'caution' : 'high';
  const color = level === 'safe' ? '#5EEAD4' : level === 'caution' ? '#FCD34D' : '#FDA4AF';
  const pct   = kpa !== null ? Math.min(100, (kpa / 200) * 100) : 0;

  return (
    <div>
      <div style={{ fontSize: 8.5, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(255,255,255,0.22)', marginBottom: 7 }}>
        Primary Safety Metric · Von Mises Stress
      </div>

      {/* Big value */}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 9, flexWrap: 'wrap' }}>
        <div style={{
          fontFamily: 'var(--font-mono)', fontSize: 28, fontWeight: 700,
          letterSpacing: '-0.02em', lineHeight: 1,
          color: level ? color : 'rgba(255,255,255,0.12)',
        }}>
          {kpa !== null ? kpa.toFixed(3) : isBusy ? '···' : '—'}
        </div>
        {kpa !== null && <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)' }}>kPa</span>}
        {level && (
          <span style={{
            marginLeft: 2, padding: '2px 8px', borderRadius: 6,
            fontSize: 9, fontWeight: 700, letterSpacing: '0.08em',
            background: `${color}1a`, color, border: `1px solid ${color}44`,
          }}>
            {level === 'safe' ? 'SAFE' : level === 'caution' ? 'CAUTION' : 'HIGH RISK'}
          </span>
        )}
      </div>

      {/* Gradient threshold bar */}
      <div style={{ position: 'relative', height: 5, background: 'rgba(255,255,255,0.05)', borderRadius: 100, marginBottom: 7, overflow: 'visible' }}>
        <motion.div
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          style={{
            position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 100,
            background: `linear-gradient(90deg, #5EEAD4, ${level ? color : '#5EEAD4'})`,
            boxShadow: level ? `0 0 8px ${color}55` : 'none',
          }}
        />
        <div style={{ position: 'absolute', left: '25%', top: -3, bottom: -3, width: 1.5, background: 'rgba(252,211,77,0.4)', borderRadius: 1 }} />
        <div style={{ position: 'absolute', left: '75%', top: -3, bottom: -3, width: 1.5, background: 'rgba(253,164,175,0.4)', borderRadius: 1 }} />
      </div>

      {/* Threshold chips */}
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {([
          { label: 'Safe <50',       color: '#5EEAD4' },
          { label: 'Caution 50–150', color: '#FCD34D' },
          { label: 'High >150',      color: '#FDA4AF' },
        ] as const).map(t => (
          <span key={t.label} style={{
            padding: '1px 6px', borderRadius: 5, fontSize: 7.5, fontWeight: 600,
            background: `${t.color}10`, color: t.color, border: `1px solid ${t.color}22`,
            letterSpacing: '0.03em',
          }}>
            {t.label}
          </span>
        ))}
      </div>
    </div>
  );
}

// ── Mini secondary metric ─────────────────────────────────────────────────────
function MiniMetric({ label, value, accent, dim, subLabel }: {
  label: string; value: string; accent: string; dim?: boolean; subLabel?: string;
}) {
  return (
    <div style={{
      borderRadius: 8,
      border: `1px solid ${dim ? 'rgba(255,255,255,0.06)' : accent + '28'}`,
      background: dim ? 'rgba(255,255,255,0.015)' : `${accent}09`,
      padding: '6px 8px',
      position: 'relative', overflow: 'hidden',
    }}>
      {!dim && (
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5, background: `linear-gradient(90deg, ${accent}55, transparent)` }} />
      )}
      <div style={{ fontSize: 7.5, textTransform: 'uppercase', letterSpacing: '0.1em', color: dim ? 'rgba(255,255,255,0.18)' : `${accent}99`, marginBottom: 2 }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 600, color: dim ? 'rgba(255,255,255,0.15)' : accent }}>
        {value}
      </div>
      {subLabel && <div style={{ fontSize: 7, color: 'rgba(255,255,255,0.18)', marginTop: 1 }}>{subLabel}</div>}
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
export function TelemetryHUD({ wsState, stlFiles, selectedStructure, uncertainty, onStructureClick }: TelemetryHUDProps) {
  const hasData  = wsState.maxStressKpa !== null;
  const isBusy   = ['connecting', 'solver_running', 'streaming'].includes(wsState.status);
  const [search, setSearch]           = useState('');
  const [activeTab, setActiveTab]     = useState<'metrics' | 'structures'>('metrics');
  const [filterGroup, setFilterGroup] = useState('All');

  const strain = useMemo(() => {
    if (!wsState.maxStressKpa) return null;
    return Math.min(0.999, wsState.maxStressKpa / 200);
  }, [wsState.maxStressKpa]);

  const displacementMm = useMemo(() => {
    if (!wsState.displacementField || wsState.displacementField.length === 0) return null;
    const field = wsState.displacementField as number[][];
    let maxMag = 0;
    for (const d of field) {
      if (Array.isArray(d)) {
        const mag = Math.sqrt((d[0] ?? 0) ** 2 + (d[1] ?? 0) ** 2 + (d[2] ?? 0) ** 2);
        if (mag > maxMag) maxMag = mag;
      }
    }
    return maxMag * 90;
  }, [wsState.displacementField]);

  const confidencePct = uncertainty?.confidence_pct ?? null;

  const filteredFiles = useMemo(() => {
    let files = stlFiles;
    if (filterGroup !== 'All') files = files.filter(f => getRegionGroup(f.name) === filterGroup);
    if (search.trim()) {
      const q = search.toLowerCase();
      files = files.filter(f => f.name.toLowerCase().includes(q));
    }
    return files;
  }, [stlFiles, search, filterGroup]);

  const groupedFiles = useMemo(() => {
    const groups: Record<string, STLFileInfo[]> = {};
    for (const f of filteredFiles) {
      const g = getRegionGroup(f.name);
      if (!groups[g]) groups[g] = [];
      groups[g].push(f);
    }
    return groups;
  }, [filteredFiles]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 28, delay: 0.15 }}
    >
      <div className="card" style={{ padding: '10px 12px' }}>

        {/* Tab bar */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 10 }}>
          {(['metrics', 'structures'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              style={{
                flex: 1, padding: '4px 6px', borderRadius: 8,
                fontSize: 9.5, fontWeight: 600, letterSpacing: '0.04em',
                cursor: 'pointer', transition: 'all 0.15s', fontFamily: 'var(--font)',
                background: activeTab === tab ? 'rgba(94,234,212,0.1)' : 'rgba(255,255,255,0.03)',
                color: activeTab === tab ? '#5EEAD4' : 'rgba(255,255,255,0.3)',
                border: `1px solid ${activeTab === tab ? 'rgba(94,234,212,0.3)' : 'rgba(255,255,255,0.07)'}`,
              }}
            >
              {tab === 'metrics' ? 'Metrics' : `Structures${stlFiles.length > 0 ? ` · ${stlFiles.length}` : ''}`}
            </button>
          ))}
        </div>

        {/* ══ METRICS TAB ══ */}
        {activeTab === 'metrics' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

            {/* Primary metric card */}
            <div style={{
              padding: '10px 10px 12px', borderRadius: 10,
              border: `1px solid ${hasData ? 'rgba(94,234,212,0.18)' : 'rgba(255,255,255,0.06)'}`,
              background: hasData ? 'rgba(94,234,212,0.03)' : 'rgba(255,255,255,0.015)',
              position: 'relative', overflow: 'hidden',
            }}>
              {hasData && <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1.5, background: 'linear-gradient(90deg, #5EEAD477, transparent)' }} />}
              <PrimaryMetric kpa={wsState.maxStressKpa} isBusy={isBusy} />
            </div>

            {/* Secondary metrics */}
            <div>
              <div style={{ fontSize: 7.5, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'rgba(255,255,255,0.18)', marginBottom: 5 }}>
                Secondary Metrics
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
                <MiniMetric label="Strain"  value={strain !== null ? strain.toFixed(4) : isBusy ? '···' : '—'} accent="#86efac" dim={strain === null} subLabel="von Mises" />
                <MiniMetric label="Displ."  value={displacementMm !== null ? `${displacementMm.toFixed(1)}mm` : isBusy ? '···' : '—'} accent="#c084fc" dim={displacementMm === null} subLabel="max field" />
                <MiniMetric label="Conf."   value={confidencePct !== null ? `${confidencePct.toFixed(0)}%` : isBusy ? '···' : '—'} accent="#5EEAD4" dim={confidencePct === null} subLabel="AI model" />
              </div>
            </div>

            {/* Status */}
            <div style={{ fontFamily: 'monospace', fontSize: 9, color: 'rgba(255,255,255,0.2)' }}>
              {isBusy
                ? <motion.span animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.2, repeat: Infinity }}>Computing FDM solution…</motion.span>
                : wsState.status === 'complete'
                  ? `Updated ${new Date().toLocaleTimeString()}`
                  : 'Select a structure to analyse'}
            </div>
          </div>
        )}

        {/* ══ STRUCTURES TAB ══ */}
        {activeTab === 'structures' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>

            {/* Filter chips */}
            <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
              {FILTER_CHIPS.map(chip => (
                <button
                  key={chip}
                  onClick={() => setFilterGroup(chip)}
                  style={{
                    padding: '2px 7px', borderRadius: 6, fontFamily: 'var(--font)',
                    fontSize: 8.5, fontWeight: filterGroup === chip ? 600 : 400,
                    cursor: 'pointer', transition: 'all 0.12s',
                    background: filterGroup === chip ? 'rgba(94,234,212,0.12)' : 'rgba(255,255,255,0.03)',
                    color: filterGroup === chip ? '#5EEAD4' : 'rgba(255,255,255,0.32)',
                    border: `1px solid ${filterGroup === chip ? 'rgba(94,234,212,0.3)' : 'rgba(255,255,255,0.07)'}`,
                  }}
                >
                  {chip}
                </button>
              ))}
            </div>

            {/* Search */}
            {stlFiles.length > 8 && (
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search structures…"
                style={{
                  width: '100%', padding: '5px 8px',
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: 8, outline: 'none',
                  color: 'var(--text-muted)', fontSize: 11,
                  fontFamily: 'var(--font)', boxSizing: 'border-box',
                }}
              />
            )}

            {/* Grouped list */}
            {stlFiles.length === 0 ? (
              <motion.div
                animate={{ opacity: [0.3, 0.7, 0.3] }}
                transition={{ duration: 2, repeat: Infinity }}
                style={{ fontSize: 11, color: 'var(--text-dim)', textAlign: 'center', padding: '12px 0' }}
              >
                Loading structures…
              </motion.div>
            ) : (
              <div>
                {Object.entries(groupedFiles).map(([group, files]) => (
                  <div key={group} style={{ marginBottom: 8 }}>
                    <div style={{
                      fontSize: 7.5, textTransform: 'uppercase', letterSpacing: '0.12em',
                      color: 'rgba(255,255,255,0.2)', padding: '3px 2px 3px',
                      borderBottom: '1px solid rgba(255,255,255,0.05)', marginBottom: 3,
                      display: 'flex', justifyContent: 'space-between',
                    }}>
                      <span>{group}</span><span style={{ opacity: 0.5 }}>{files.length}</span>
                    </div>
                    {files.map(f => {
                      const color    = getRegionColor(f.name);
                      const isActive = selectedStructure?.filename === f.filename;
                      return (
                        <button
                          key={f.filename}
                          onClick={() => onStructureClick(f)}
                          style={{
                            padding: '5px 9px 5px 11px', marginBottom: 2, borderRadius: 7,
                            border: `1px solid ${isActive ? color + 'cc' : color + '20'}`,
                            background: isActive ? color + '1a' : 'rgba(255,255,255,0.015)',
                            color: isActive ? color : 'rgba(255,255,255,0.48)',
                            fontSize: 10, lineHeight: 1.35, textAlign: 'left',
                            cursor: 'pointer',
                            boxShadow: isActive ? `inset 3px 0 0 ${color}, 0 0 12px ${color}22` : `inset 3px 0 0 ${color}44`,
                            transition: 'all 0.12s',
                            fontFamily: 'var(--font)', fontWeight: isActive ? 600 : 400,
                            width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                          }}
                        >
                          <span>{f.name}</span>
                          {isActive && <span style={{ fontSize: 7.5, opacity: 0.6, letterSpacing: '0.06em' }}>ACTIVE</span>}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}
