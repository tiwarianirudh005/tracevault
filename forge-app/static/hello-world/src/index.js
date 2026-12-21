import React from 'react';
import ReactDOM from 'react-dom';
import '@atlaskit/css-reset';
import './styles/tracevault.css';
import { isStandalone } from './utils/forgeBridge';
import App from './App';

if (isStandalone && typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.classList.add('tv-standalone');
    document.documentElement.setAttribute('data-color-mode', 'light');
}

ReactDOM.render(
    <React.StrictMode>
        <App />
    </React.StrictMode>,
    document.getElementById('root')
);
