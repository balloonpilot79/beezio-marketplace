import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import DemoTown from './DemoTown';
import './demo-town.css';

createRoot(document.getElementById('demo-town')!).render(
  <StrictMode>
    <BrowserRouter><DemoTown /></BrowserRouter>
  </StrictMode>,
);
