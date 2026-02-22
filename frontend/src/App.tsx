import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { NeuroSimPage } from './pages/NeuroSimPage';
import { STLViewerPage } from './pages/STLViewerPage';

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Navigate to="/NeuroSim" replace />} />
        <Route path="/NeuroSim" element={<NeuroSimPage />} />
        <Route path="/stl-viewer" element={<STLViewerPage />} />
      </Routes>
    </Router>
  );
}

export default App;

