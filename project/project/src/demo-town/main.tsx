import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import DemoTown from './DemoTown';
import '../index.css';
import '../styles/beezio-home.css';
import './demo-town.css';

createRoot(document.getElementById('demo-town')!).render(
  <StrictMode>
    <BrowserRouter><DemoTown /></BrowserRouter>
  </StrictMode>,
);
