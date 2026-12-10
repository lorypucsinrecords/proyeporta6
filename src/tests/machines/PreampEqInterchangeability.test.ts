import { afterEach, describe, expect, it } from 'vitest';
import { PROJECT_SAMPLE_RATE } from '../../audio/AudioStandard';
import { universalProcessorRegistry } from '../../dsp/effects/ProcessorRegistry';
import '../../dsp/effects/UniversalProcessorCatalog';
import { AudioEngine } from '../../engine/AudioEngine';
import {
  listEqualizerHardwareModules,
  listPreampHardwareModules,
} from '../../machines/HardwareModuleCatalog';
import { param } from '../../machines/Machine';
import type { PortastudioHardwareConfig } from '../../machines/MachineHardwareConfig';
import {
  listRegisteredMachines,
  registerMachineHardwareConfig,
  unregisterMachine,
} from '../../machines/MachineRegistry';
import { TASCAM_244_CAPABILITIES, TASCAM_244_HARDWARE_CONFIG } from '../../machines/tascam244/Tascam244Config';
import { MixerChannel } from '../../mixer/Channel';
import {
  ChannelMixerState,
  createInitialSessionForMachine,
  normalizeLoadedSession,
} from '../../session/Session';
import {
  exportPortableSessionPackage,
  parsePortableSessionPackage,
} from '../../session/SessionPersistence';
import { TEAC_144_HARDWARE_CONFIG } from '../../machines/teac144/Teac144Config';

const TEST_OLDER_MACHINE_ID = 'test-teac-1975';
const TEST_NEWER_MACHINE_ID = 'test-tascam-1985';

function buildSyntheticMachine(
  machineId: string,
  displayName: string,
  releaseYear: number
): PortastudioHardwareConfig {
  return {
    ...TASCAM_244_HARDWARE_CONFIG,
    identity: {
      machineId,
      displayName,
      shortName: displayName,
      manufacturer: 'Test Lab',
      releaseYear,
      implementationStatus: 'full-dsp',
    },
    capabilities: {
      ...TASCAM_244_CAPABILITIES,
      machineId,
      displayName,
      releaseYear,
    },
    preamp: {
      ...TASCAM_244_HARDWARE_CONFIG.preamp,
      trimRangeDb: param(40, 'VERIFIED', 'Test 40 dB trim'),
    },
    equalizer: {
      ...TASCAM_244_HARDWARE_CONFIG.equalizer,
      gainRangeDb: param(12, 'VERIFIED', 'Test ±12 dB EQ'),
    },
  };
}

function makeChannel(id: 1 | 2 | 3 | 4, overrides: Partial<ChannelMixerState> = {}): ChannelMixerState {
  return {
    id,
    inputSelect: 'mic-line',
    trimDb: 0,
    eqLowMidFreqHz: 250,
    eqLowMidGainDb: 0,
    eqMidHighFreqHz: 3000,
    eqMidHighGainDb: 0,
    auxMode: 'off',
    auxGain: 0,
    auxPan: 0,
    fader: 0.7,
    pan: 0,
    busLAssign: 'off',
    busRAssign: 'off',
    tapeCueGain: 0.7,
    tapeCuePan: 0,
    ...overrides,
  };
}

function measureGainDb(
  fn: (sample: number) => number,
  freqHz: number,
  sampleRate = PROJECT_SAMPLE_RATE
): number {
  const settle = Math.floor(sampleRate * 0.12);
  const measure = Math.floor(sampleRate * 0.08);
  const amp = 0.04;
  let inSq = 0;
  let outSq = 0;
  for (let i = 0; i < settle + measure; i++) {
    const x = amp * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
    const y = fn(x);
    if (i >= settle) {
      inSq += x * x;
      outSq += y * y;
    }
  }
  return 20 * Math.log10(Math.max(1e-12, Math.sqrt(outSq / measure)) / Math.max(1e-12, Math.sqrt(inSq / measure)));
}

afterEach(() => {
  unregisterMachine(TEST_OLDER_MACHINE_ID);
  unregisterMachine(TEST_NEWER_MACHINE_ID);
});

describe('Etapa 2: Orden cronológico, PRE/EQ independientes e identidad C.A.S.E. v1.0', () => {
  it('1. Ordena cronológicamente los portaestudios por año de lanzamiento ascendente y expone CATE 144 / CATSAM 244', () => {
    const baseMachines = listRegisteredMachines();
    expect(baseMachines.map((m) => [m.machineId, m.displayName, m.releaseYear])).toEqual([
      ['teac-144', 'CATE 144 Portastudio (1979)', 1979],
      ['tascam-244', 'CATSAM 244 Portastudio', 1982],
    ]);
    expect(baseMachines.map((m) => m.hardwareConfig?.identity.shortName)).toEqual([
      'CATE 144',
      'CATSAM 244',
    ]);

    // Registrar modelos sintéticos anteriores y posteriores verifica orden cronológico automático
    registerMachineHardwareConfig(buildSyntheticMachine(TEST_NEWER_MACHINE_ID, 'Z-OlderName LaterYear', 1985));
    registerMachineHardwareConfig(buildSyntheticMachine(TEST_OLDER_MACHINE_ID, 'A-EarlyModel', 1975));

    const updated = listRegisteredMachines();
    expect(updated.map((m) => [m.machineId, m.releaseYear])).toEqual([
      [TEST_OLDER_MACHINE_ID, 1975],
      ['teac-144', 1979],
      ['tascam-244', 1982],
      [TEST_NEWER_MACHINE_ID, 1985],
    ]);
  });

  it('2. Mantiene el catálogo de módulos de hardware PRE/EQ separado del motor universal de efectos', () => {
    const preamps = listPreampHardwareModules();
    const eqs = listEqualizerHardwareModules();

    expect(preamps.map((m) => [m.modelId, m.shortName, m.releaseYear])).toEqual([
      ['teac-144', 'CATE 144', 1979],
      ['tascam-244', 'CATSAM 244', 1982],
    ]);
    expect(eqs.map((m) => [m.modelId, m.shortName, m.releaseYear, m.topology])).toEqual([
      ['teac-144', 'CATE 144', 1979, 'two-band-shelving'],
      ['tascam-244', 'CATSAM 244', 1982, 'two-band-parametric'],
    ]);

    const fxTypes = universalProcessorRegistry.listDescriptors().map((p) => p.type);
    expect(fxTypes).not.toContain('teac-144');
    expect(fxTypes).not.toContain('tascam-244');
    expect(fxTypes.some((t) => t.includes('preamp'))).toBe(false);
  });

  it('3. Permite intercambiar PRE y EQ independientemente entre canales sin alterar la máquina activa', () => {
    const engine = new AudioEngine(undefined, { machineId: 'teac-144' });
    const baseSnap = engine.getSnapshot();
    expect(baseSnap.hardwareConfig.identity.machineId).toBe('teac-144');

    // CH 1: PRE de TASCAM 244 + EQ de TEAC 144
    // CH 2: PRE de TEAC 144 + EQ de TASCAM 244
    const ch1 = baseSnap.session.mixer.channels[0];
    const ch2 = baseSnap.session.mixer.channels[1];

    engine.updateChannel(0, {
      ...ch1,
      preampModelId: 'tascam-244',
      eqModelId: 'teac-144',
      trimDb: 48,
      eqLowMidFreqHz: 100,
      eqLowMidGainDb: 8,
    });
    engine.updateChannel(1, {
      ...ch2,
      preampModelId: 'teac-144',
      eqModelId: 'tascam-244',
      trimDb: 45,
      eqLowMidFreqHz: 500,
      eqLowMidGainDb: 14,
    });

    const afterSnap = engine.getSnapshot();
    // La máquina anfitriona sigue siendo TEAC 144
    expect(afterSnap.hardwareConfig.identity.machineId).toBe('teac-144');
    expect(afterSnap.session.machineId).toBe('teac-144');

    // Independencia entre canales
    expect(afterSnap.session.mixer.channels[0].preampModelId).toBe('tascam-244');
    expect(afterSnap.session.mixer.channels[0].eqModelId).toBe('teac-144');
    expect(afterSnap.session.mixer.channels[1].preampModelId).toBe('teac-144');
    expect(afterSnap.session.mixer.channels[1].eqModelId).toBe('tascam-244');
    expect(afterSnap.session.mixer.channels[2].preampModelId).toBe('teac-144');
    expect(afterSnap.session.mixer.channels[2].eqModelId).toBe('teac-144');
    engine.dispose();
  }, 30000);

  it('4. Aplica comportamiento DSP real distinto al intercambiar PRE (144 vs 244) y EQ (Baxandall vs Paramétrico)', () => {
    // 4A. Comparar PRE: con Trim=50 dB en modo MIC-LINE, PRE 244 entrega +50 dB mientras PRE 144 limita a 45 dB
    const chWith244Pre = new MixerChannel(
      PROJECT_SAMPLE_RATE,
      makeChannel(1, {
        preampModelId: 'tascam-244',
        eqModelId: 'teac-144',
        trimDb: 50,
      }),
      {
        machineId: 'teac-144',
        preamp: listPreampHardwareModules().find((m) => m.modelId === 'teac-144')!.config,
        equalizer: listEqualizerHardwareModules().find((m) => m.modelId === 'teac-144')!.config,
      }
    );
    const chWith144Pre = new MixerChannel(
      PROJECT_SAMPLE_RATE,
      makeChannel(2, {
        preampModelId: 'teac-144',
        eqModelId: 'teac-144',
        trimDb: 50,
      }),
      {
        machineId: 'teac-144',
        preamp: listPreampHardwareModules().find((m) => m.modelId === 'teac-144')!.config,
        equalizer: listEqualizerHardwareModules().find((m) => m.modelId === 'teac-144')!.config,
      }
    );

    const probe = 0.0002;
    let out244Pre = 0;
    let out144Pre = 0;
    for (let i = 0; i < 64; i++) {
      out244Pre = chWith244Pre.processSample(probe).preFaderPreInsert;
      out144Pre = chWith144Pre.processSample(probe).preFaderPreInsert;
    }
    const dbDiffPre = 20 * Math.log10(Math.abs(out244Pre) / Math.abs(out144Pre));
    expect(dbDiffPre).toBeGreaterThan(4.0);
    expect(dbDiffPre).toBeLessThan(6.0);

    // 4B. Comparar EQ: en máquina TASCAM 244, cambiar CH 1 a EQ TEAC 144 (Baxandall 100Hz/10kHz ±10 dB)
    //     versus CH 2 con EQ TASCAM 244 (Paramétrico 62-1500Hz ±15 dB)
    const chHost244Eq144 = new MixerChannel(
      PROJECT_SAMPLE_RATE,
      makeChannel(1, {
        inputSelect: 'tape',
        preampModelId: 'tascam-244',
        eqModelId: 'teac-144',
        eqLowMidFreqHz: 100,
        eqLowMidGainDb: 15, // Baxandall debe limitar a ±10 dB
      }),
      {
        machineId: 'tascam-244',
        preamp: TASCAM_244_HARDWARE_CONFIG.preamp,
        equalizer: TASCAM_244_HARDWARE_CONFIG.equalizer,
      }
    );
    const chHost244Eq244 = new MixerChannel(
      PROJECT_SAMPLE_RATE,
      makeChannel(2, {
        inputSelect: 'tape',
        preampModelId: 'tascam-244',
        eqModelId: 'tascam-244',
        eqLowMidFreqHz: 400,
        eqLowMidGainDb: 15, // Paramétrico alcanza +15 dB en 400 Hz
      }),
      {
        machineId: 'tascam-244',
        preamp: TASCAM_244_HARDWARE_CONFIG.preamp,
        equalizer: TASCAM_244_HARDWARE_CONFIG.equalizer,
      }
    );

    const baxandallGainAt400Hz = measureGainDb((x) => chHost244Eq144.processSample(x).postEqSample, 400);
    const parametricGainAt400Hz = measureGainDb((x) => chHost244Eq244.processSample(x).postEqSample, 400);
    // Paramétrico centrado en 400 Hz (+15 dB) debe exceder claramente al Baxandall shelf de 100 Hz a 400 Hz
    expect(parametricGainAt400Hz).toBeGreaterThan(12.5);
    expect(baxandallGainAt400Hz).toBeLessThan(6.0);
  });

  it('5. Persiste selecciones PRE y EQ independientes por canal en sesión portable y compatibilidad retroactiva', () => {
    const engine = new AudioEngine(undefined, { machineId: 'teac-144' });
    const ch1 = engine.getSnapshot().session.mixer.channels[0];
    const ch3 = engine.getSnapshot().session.mixer.channels[2];

    engine.updateChannel(0, {
      ...ch1,
      preampModelId: 'tascam-244',
      eqModelId: 'tascam-244',
      trimDb: 47,
      eqLowMidFreqHz: 420,
      eqLowMidGainDb: 12,
    });
    engine.updateChannel(2, {
      ...ch3,
      preampModelId: 'teac-144',
      eqModelId: 'tascam-244',
      eqMidHighFreqHz: 5200,
      eqMidHighGainDb: -11,
    });

    const exported = exportPortableSessionPackage(
      engine.getSnapshot().session,
      engine.getCassetteBundle()
    );
    const parsed = parsePortableSessionPackage(exported);

    expect(parsed.session.machineId).toBe('teac-144');
    expect(parsed.session.mixer.channels[0].preampModelId).toBe('tascam-244');
    expect(parsed.session.mixer.channels[0].eqModelId).toBe('tascam-244');
    expect(parsed.session.mixer.channels[0].trimDb).toBe(47);
    expect(parsed.session.mixer.channels[1].preampModelId).toBe('teac-144');
    expect(parsed.session.mixer.channels[1].eqModelId).toBe('teac-144');
    expect(parsed.session.mixer.channels[2].preampModelId).toBe('teac-144');
    expect(parsed.session.mixer.channels[2].eqModelId).toBe('tascam-244');

    const fresh = new AudioEngine();
    fresh.loadFullSession(parsed.session, parsed.cassette);
    const restored = fresh.getSnapshot();
    expect(restored.session.machineId).toBe('teac-144');
    expect(restored.session.mixer.channels[0].preampModelId).toBe('tascam-244');
    expect(restored.session.mixer.channels[0].eqModelId).toBe('tascam-244');
    expect(restored.session.mixer.channels[2].eqModelId).toBe('tascam-244');

    // Compatibilidad retroactiva: sesión antigua sin preampModelId / eqModelId adopta los de su máquina
    const legacy = createInitialSessionForMachine({
      id: 'legacy-144',
      cassetteId: 'cas-144',
      machineId: 'teac-144',
    });
    delete legacy.mixer.channels[0].preampModelId;
    delete legacy.mixer.channels[0].eqModelId;
    const normalized = normalizeLoadedSession(legacy);
    expect(normalized.mixer.channels[0].preampModelId).toBe('teac-144');
    expect(normalized.mixer.channels[0].eqModelId).toBe('teac-144');

    engine.dispose();
    fresh.dispose();
  }, 30000);

  it('6. Conserva la identidad auténtica de cada modelo (CATE 144 y CATSAM 244) con sus años históricos', () => {
    expect(TEAC_144_HARDWARE_CONFIG.identity.machineId).toBe('teac-144');
    expect(TEAC_144_HARDWARE_CONFIG.identity.shortName).toBe('CATE 144');
    expect(TEAC_144_HARDWARE_CONFIG.identity.releaseYear).toBe(1979);

    expect(TASCAM_244_HARDWARE_CONFIG.identity.machineId).toBe('tascam-244');
    expect(TASCAM_244_HARDWARE_CONFIG.identity.shortName).toBe('CATSAM 244');
    expect(TASCAM_244_HARDWARE_CONFIG.identity.releaseYear).toBe(1982);
  });
});
