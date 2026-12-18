import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { load } from './store';
import { start } from './ui/app';

registerSW({ immediate: true });
load().then(start);
