import { createRoot } from 'react-dom/client';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import VaultShell from './components/VaultShell';
import QuickWindow from './components/QuickWindow';
import './styles.css';

const native = isTauri();
const label = native ? getCurrentWebviewWindow().label : 'main';
createRoot(document.getElementById('root')!).render(
  label === 'quick-add' || label === 'quick-find' ? <QuickWindow kind={label} /> : <VaultShell native={native} />,
);
