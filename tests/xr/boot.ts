import { XRDevice, metaQuest3 } from 'iwer';

const device = new XRDevice(metaQuest3);
device.installRuntime({ forceInstall: true });
(window as unknown as { __iwer: XRDevice }).__iwer = device;

await import('../../src/main.ts');
