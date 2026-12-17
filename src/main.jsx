import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './interface.css';
import './styles.css';
import './shell.css';
import './audit.css';
import './settings.css';

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
