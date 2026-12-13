import './ui/styles.css';
import { PRODUCT_NAME } from './app/config';
import { installE2eHook } from './app/e2e-hook';
import { startField } from './render/field-scene';

document.title = PRODUCT_NAME;

startField(
  'field',
  import.meta.env.PROD && import.meta.env.MODE === 'e2e'
    ? installE2eHook
    : undefined,
);
