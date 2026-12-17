import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './theme.css';
import './app.css';
import './motion.css';
import './court.css';
import { JumpIntro } from './JumpIntro';

createRoot(document.getElementById('root')!).render(<StrictMode><JumpIntro /><App /></StrictMode>);



