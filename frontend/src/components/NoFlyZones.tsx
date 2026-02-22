import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface Props {
  visible: boolean;
  brainBounds: THREE.Box3 | null;
}

// Two hardcoded no-fly zones in normalized [-1,1] brain space
// These positions are well within the brain interior
const HARDCODED_ZONES = [
  { id: 'nfz-1', norm: [ 0.18,  0.20, 0.05] as [number,number,number], radius: 0.20 },
  { id: 'nfz-2', norm: [-0.22, -0.10, 0.10] as [number,number,number], radius: 0.17 },
];

const ZONE_COLOR = '#4B0000';

// Maps normalized [-1,1] coords to world space using per-axis scaling
// so the result is guaranteed inside the bounding box
function normToWorld(norm: [number, number, number], bounds: THREE.Box3): THREE.Vector3 {
  const center = bounds.getCenter(new THREE.Vector3());
  const size   = bounds.getSize(new THREE.Vector3());
  return new THREE.Vector3(
    center.x + norm[0] * (size.x / 2) * 0.75, // 0.75 = keep away from edges
    center.y + norm[1] * (size.y / 2) * 0.75,
    center.z + norm[2] * (size.z / 2) * 0.75,
  );
}

function ZoneSphere({ norm, radius, brainBounds }: {
  norm: [number, number, number];
  radius: number;
  brainBounds: THREE.Box3;
}) {
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  const worldPos  = normToWorld(norm, brainBounds);
  const size      = brainBounds.getSize(new THREE.Vector3());
  const minAxis   = Math.min(size.x, size.y, size.z);
  const worldRadius = radius * minAxis * 0.5;

  useFrame(({ clock }) => {
    if (!matRef.current) return;
    const t = clock.elapsedTime;
    matRef.current.opacity = 0.75 + Math.sin(t * 2.2) * 0.10;
  });

  return (
    <mesh position={worldPos.toArray()}>
      <sphereGeometry args={[worldRadius, 20, 20]} />
      <meshBasicMaterial
        ref={matRef}
        color={ZONE_COLOR}
        transparent
        opacity={0.75}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

export function NoFlyZoneOverlay({ visible, brainBounds }: Props) {
  if (!visible || !brainBounds) return null;

  return (
    <>
      {HARDCODED_ZONES.map(z => (
        <ZoneSphere
          key={z.id}
          norm={z.norm}
          radius={z.radius}
          brainBounds={brainBounds}
        />
      ))}
    </>
  );
}
