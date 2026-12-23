import './probe.js';                 // first: it counts the memory the libraries take from then on
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(<App />);
