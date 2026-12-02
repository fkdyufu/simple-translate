import { render } from 'preact';
import '@/styles/ui.css';
import './popup.css';
import { PopupApp } from './App';

const root = document.getElementById('app');
if (root) {
  render(<PopupApp />, root);
}
