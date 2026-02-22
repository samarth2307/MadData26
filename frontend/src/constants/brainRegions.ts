export interface BrainRegionLegendItem {
  name: string;
  color: string;
  meshTarget: string;
}

export const BRAIN_REGION_LEGEND: BrainRegionLegendItem[] = [
  { name: 'Left Hemisphere',   color: '#c9a0bc', meshTarget: 'Left Hemisphere' },
  { name: 'Right Hemisphere',  color: '#c9a0bc', meshTarget: 'Right Hemisphere' },
  { name: 'Frontal Lobe (L)',  color: '#9ec3f5', meshTarget: 'Left Hemisphere' },
  { name: 'Frontal Lobe (R)',  color: '#9ec3f5', meshTarget: 'Right Hemisphere' },
  { name: 'Parietal Lobe (L)', color: '#a0c4ff', meshTarget: 'Left Hemisphere' },
  { name: 'Parietal Lobe (R)', color: '#a0c4ff', meshTarget: 'Right Hemisphere' },
  { name: 'Temporal Lobe (L)', color: '#ffb347', meshTarget: 'Left Hemisphere' },
  { name: 'Temporal Lobe (R)', color: '#ffb347', meshTarget: 'Right Hemisphere' },
  { name: 'Occipital Lobe (L)',color: '#77d9f5', meshTarget: 'Left Hemisphere' },
  { name: 'Occipital Lobe (R)',color: '#77d9f5', meshTarget: 'Right Hemisphere' },
  { name: 'Insula (L)',        color: '#c084fc', meshTarget: 'Left Hemisphere' },
  { name: 'Insula (R)',        color: '#c084fc', meshTarget: 'Right Hemisphere' },
  { name: 'Cerebellum',        color: '#86efac', meshTarget: 'Cerebellum' },
  { name: 'Brainstem',         color: '#6ee7b7', meshTarget: 'Brainstem' },
];
