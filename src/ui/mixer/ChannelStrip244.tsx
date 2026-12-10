import React, { useMemo, useRef } from 'react';
import {
  UNIVERSAL_PROCESSOR_CATALOG,
  UniversalProcessorType,
} from '../../dsp/effects/UniversalProcessorCatalog';
import {
  listEqualizerHardwareModules,
  listPreampHardwareModules,
  resolveEqualizerModuleConfig,
  resolvePreampModuleConfig,
} from '../../machines/HardwareModuleCatalog';
import { MachineId, RecordingMode } from '../../machines/Machine';
import type { PortastudioHardwareConfig } from '../../machines/MachineHardwareConfig';
import { TASCAM_244_HARDWARE_CONFIG } from '../../machines/tascam244/Tascam244Config';
import type { AudioInputDeviceInfo } from '../../engine/AudioEngine';
import {
  ChannelMixerState,
  ChannelMonitorSource,
  isExternalChannelInput,
} from '../../session/Session';
import { LinearFader } from '../controls/LinearFader';
import { RotaryKnob } from '../controls/RotaryKnob';

interface ChannelStrip244Props {
  channelIndex: number;
  state: ChannelMixerState;
  allChannels: readonly [ChannelMixerState, ChannelMixerState, ChannelMixerState, ChannelMixerState];
  recordingMode: RecordingMode;
  availablePhysicalInputs: number;
  audioInputDevices?: AudioInputDeviceInfo[];
  hasEnumeratedAudioDevices?: boolean;
  inputSignalPresent?: boolean;
  masterFaderZero?: boolean;
  accessInsert: UniversalProcessorType;
  overloadLedLit: boolean;
  isArmedForRec: boolean;
  isActivelyRecording: boolean;
  hasRecordedAudio: boolean;
  hardwareConfig?: PortastudioHardwareConfig;
  activeFxCount?: number;
  onOpenChannelFx?: () => void;
  onChange: (next: ChannelMixerState) => void;
  onAudioInputChange?: (deviceId: string, inputChannel: 1 | 2 | 3 | 4) => void;
  onDetectAudioDevices?: () => void;
  onRecordingConflict?: (message: string | null) => void;
  onAccessInsertChange: (insert: UniversalProcessorType) => void;
  onImportAudioFile: (file: File) => void;
}

const INPUT_OPTIONS: Array<{ value: ChannelMixerState['inputSelect']; label: string }> = [
  { value: 'mic-line', label: 'MIC/LINE' },
  { value: 'line', label: 'LINE' },
  { value: 'tape', label: 'TAPE' },
  { value: 'off', label: 'OFF' },
];

const MONITOR_SOURCE_OPTIONS: Array<{ value: ChannelMonitorSource; label: string; title: string }> = [
  { value: 'channel', label: 'CH', title: 'Monitorear señal procesada del canal (Preamp + EQ)' },
  { value: 'input', label: 'IN', title: 'Monitorear entrada física directa de la placa' },
  { value: 'tape', label: 'CINTA', title: 'Monitorear pista grabada en cinta' },
];

const AUX_MODES: Array<{ value: ChannelMixerState['auxMode']; label: string }> = [
  { value: 'pre', label: 'PRE' },
  { value: 'off', label: 'OFF' },
  { value: 'post', label: 'POST' },
];

const INSERT_OPTIONS: Array<{ value: UniversalProcessorType; label: string }> =
  UNIVERSAL_PROCESSOR_CATALOG.map((p) => ({
    value: p.type,
    label: p.name,
  }));

export const ChannelStrip244: React.FC<ChannelStrip244Props> = React.memo(({
  channelIndex,
  state,
  allChannels,
  recordingMode,
  availablePhysicalInputs,
  audioInputDevices = [],
  hasEnumeratedAudioDevices = false,
  inputSignalPresent = false,
  masterFaderZero = false,
  accessInsert,
  overloadLedLit,
  isArmedForRec,
  isActivelyRecording,
  hasRecordedAudio,
  hardwareConfig = TASCAM_244_HARDWARE_CONFIG,
  activeFxCount = 0,
  onOpenChannelFx,
  onChange,
  onAudioInputChange,
  onDetectAudioDevices,
  onRecordingConflict,
  onAccessInsertChange,
  onImportAudioFile,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const patch = (partial: Partial<ChannelMixerState>) => onChange({ ...state, ...partial });

  const preampModules = useMemo(() => listPreampHardwareModules(), []);
  const eqModules = useMemo(() => listEqualizerHardwareModules(), []);

  const hostMachineId = hardwareConfig.identity.machineId;
  const activePreampModelId: MachineId = state.preampModelId ?? hostMachineId;
  const activeEqModelId: MachineId = state.eqModelId ?? hostMachineId;

  const resolvedPreamp = useMemo(
    () =>
      resolvePreampModuleConfig(
        activePreampModelId,
        activePreampModelId === hostMachineId ? hardwareConfig.preamp : undefined
      ),
    [activePreampModelId, hostMachineId, hardwareConfig.preamp]
  );

  const resolvedEq = useMemo(
    () =>
      resolveEqualizerModuleConfig(
        activeEqModelId,
        activeEqModelId === hostMachineId ? hardwareConfig.equalizer : undefined
      ),
    [activeEqModelId, hostMachineId, hardwareConfig.equalizer]
  );

  const isCustomPreamp = resolvedPreamp.modelId !== hostMachineId;
  const isCustomEq = resolvedEq.modelId !== hostMachineId;

  const activeDeviceId = state.audioInputDeviceId ?? 'default';
  const activeInputChannel = (state.audioInputChannel ?? 1) as 1 | 2 | 3 | 4;
  const selectedDeviceInfo = useMemo(() => {
    const found = audioInputDevices.find((d) => d.deviceId === activeDeviceId);
    if (found) return found;
    return {
      deviceId: activeDeviceId,
      label:
        activeDeviceId === 'test-synth'
          ? 'Sinte de prueba interno'
          : 'Placa predeterminada del sistema',
      channelCount: activeDeviceId === 'test-synth' ? 1 : Math.max(2, availablePhysicalInputs),
      connected: false,
      isVirtual: activeDeviceId === 'test-synth',
    };
  }, [audioInputDevices, activeDeviceId, availablePhysicalInputs]);

  const displayedInputCount = selectedDeviceInfo.isVirtual
    ? 1
    : Math.max(2, Math.min(4, selectedDeviceInfo.connected ? selectedDeviceInfo.channelCount : Math.max(2, availablePhysicalInputs)));

  const trimMaxDb = resolvedPreamp.config.trimRangeDb.value;
  const overloadDb = resolvedPreamp.config.overloadLedAboveNominalDb.value;

  const isTwoBandShelving = resolvedEq.config.topology === 'two-band-shelving';
  const eqGainLimit = resolvedEq.config.gainRangeDb.value;
  const lowShelfHz = resolvedEq.config.lowShelfCornerHz?.value ?? 100;
  const highShelfHz = resolvedEq.config.highShelfCornerHz?.value ?? 10000;
  const lowMidMinHz = resolvedEq.config.lowMidMinHz.value;
  const lowMidMaxHz = resolvedEq.config.lowMidMaxHz.value;
  const midHighMinHz = resolvedEq.config.midHighMinHz.value;
  const midHighMaxHz = resolvedEq.config.midHighMaxHz.value;

  const isMonoAux = hardwareConfig.busesAndInserts.auxFormat === 'mono';

  const handleSelectPreampModule = (nextModelId: MachineId) => {
    const target = resolvePreampModuleConfig(
      nextModelId,
      nextModelId === hostMachineId ? hardwareConfig.preamp : undefined
    );
    const clampedTrim = Math.min(target.config.trimRangeDb.value, state.trimDb);
    patch({ preampModelId: nextModelId, trimDb: clampedTrim });
  };

  const handleSelectEqModule = (nextModelId: MachineId) => {
    const target = resolveEqualizerModuleConfig(
      nextModelId,
      nextModelId === hostMachineId ? hardwareConfig.equalizer : undefined
    );
    const lim = target.config.gainRangeDb.value;
    const clampedLow = Math.max(-lim, Math.min(lim, state.eqLowMidGainDb));
    const clampedHigh = Math.max(-lim, Math.min(lim, state.eqMidHighGainDb));

    if (target.config.topology === 'two-band-shelving') {
      patch({
        eqModelId: nextModelId,
        eqLowMidGainDb: clampedLow,
        eqMidHighGainDb: clampedHigh,
        eqLowMidFreqHz: target.config.lowShelfCornerHz?.value ?? 100,
        eqMidHighFreqHz: target.config.highShelfCornerHz?.value ?? 10000,
      });
      return;
    }

    const loMin = target.config.lowMidMinHz.value;
    const loMax = target.config.lowMidMaxHz.value;
    const hiMin = target.config.midHighMinHz.value;
    const hiMax = target.config.midHighMaxHz.value;
    const prevWasShelving = resolvedEq.config.topology === 'two-band-shelving';
    const nextLoHz =
      !prevWasShelving && state.eqLowMidFreqHz >= loMin && state.eqLowMidFreqHz <= loMax
        ? state.eqLowMidFreqHz
        : Math.round((loMin + loMax) / 2);
    const nextHiHz =
      !prevWasShelving && state.eqMidHighFreqHz >= hiMin && state.eqMidHighFreqHz <= hiMax
        ? state.eqMidHighFreqHz
        : Math.round((hiMin + hiMax) / 2);

    patch({
      eqModelId: nextModelId,
      eqLowMidGainDb: clampedLow,
      eqMidHighGainDb: clampedHigh,
      eqLowMidFreqHz: nextLoHz,
      eqMidHighFreqHz: nextHiHz,
    });
  };

  const canAssignBusTarget = (
    bus: 'L' | 'R',
    targetTrack: 1 | 2 | 3 | 4
  ): { allowed: boolean; reason?: string } => {
    const busId = bus === 'L' ? 'machine-bus-l' : 'machine-bus-r';
    const busDesc = hardwareConfig.busesAndInserts.machineBuses.find((b) => b.id === busId);
    if (busDesc && !busDesc.recordAssignableTracks.includes(targetTrack)) {
      return { allowed: false, reason: `${busId} no admite pista ${targetTrack}.` };
    }
    for (let i = 0; i < 4; i++) {
      if (i === channelIndex) continue;
      const other = allChannels[i];
      if (other.inputSelect === 'off') continue;
      if (bus === 'L' && other.busLAssign !== 'off' && other.busLAssign !== targetTrack) {
        return { allowed: false, reason: `El BUS L ya está asignado a CH ${other.id} (Pista ${other.busLAssign}).` };
      }
      if (bus === 'R' && other.busRAssign !== 'off' && other.busRAssign !== targetTrack) {
        return { allowed: false, reason: `El BUS R ya está asignado a CH ${other.id} (Pista ${other.busRAssign}).` };
      }
    }
    return { allowed: true };
  };

  const canBusL1 = canAssignBusTarget('L', 1);
  const canBusL3 = canAssignBusTarget('L', 3);
  const canBusR2 = canAssignBusTarget('R', 2);
  const canBusR4 = canAssignBusTarget('R', 4);

  const toggleBusL = (target: 1 | 3) => {
    if (recordingMode !== 'sync') return;
    if (state.busLAssign === target) {
      patch({
        busLAssign: 'off',
        ...(state.busRAssign === 'off' ? { recArmed: false } : {}),
      });
      return;
    }
    const allowed = target === 1 ? canBusL1.allowed : canBusL3.allowed;
    if (!allowed) return;
    patch({
      busLAssign: target,
      recArmed: true,
      inputSelect: state.inputSelect === 'off' ? 'mic-line' : state.inputSelect,
    });
  };

  const toggleBusR = (target: 2 | 4) => {
    if (recordingMode !== 'sync') return;
    if (state.busRAssign === target) {
      patch({
        busRAssign: 'off',
        ...(state.busLAssign === 'off' ? { recArmed: false } : {}),
      });
      return;
    }
    const allowed = target === 2 ? canBusR2.allowed : canBusR4.allowed;
    if (!allowed) return;
    patch({
      busRAssign: target,
      recArmed: true,
      inputSelect: state.inputSelect === 'off' ? 'mic-line' : state.inputSelect,
    });
  };

  const naturalSyncBus: 'L' | 'R' = channelIndex % 2 === 0 ? 'L' : 'R';
  const naturalSyncTrack = (channelIndex + 1) as 1 | 2 | 3 | 4;
  const assignedTrackInSync: number | null =
    state.busLAssign !== 'off'
      ? state.busLAssign
      : state.busRAssign !== 'off'
      ? state.busRAssign
      : null;

  const isChannelRecArmed =
    recordingMode === 'four-channel'
      ? isArmedForRec && state.recArmed !== false
      : state.recArmed !== false && state.inputSelect !== 'off' && assignedTrackInSync !== null;

  const armedTrackNumber =
    recordingMode === 'four-channel'
      ? state.id
      : assignedTrackInSync ?? naturalSyncTrack;

  const fourChOtherArmedCount = allChannels.reduce(
    (acc, c, idx) =>
      idx !== channelIndex && isExternalChannelInput(c.inputSelect) && c.recArmed !== false
        ? acc + 1
        : acc,
    0
  );

  const syncBusConflict = (() => {
    if (recordingMode !== 'sync') return null;
    for (let i = 0; i < 4; i++) {
      if (i === channelIndex) continue;
      const other = allChannels[i];
      if (other.inputSelect === 'off') continue;
      if (naturalSyncBus === 'L' && other.busLAssign !== 'off' && other.busLAssign !== naturalSyncTrack) {
        return `BUS L en uso por CH ${other.id} (P${other.busLAssign})`;
      }
      if (naturalSyncBus === 'R' && other.busRAssign !== 'off' && other.busRAssign !== naturalSyncTrack) {
        return `BUS R en uso por CH ${other.id} (P${other.busRAssign})`;
      }
    }
    return null;
  })();

  const handleToggleChannelRecordArm = () => {
    onRecordingConflict?.(null);

    if (recordingMode === 'four-channel') {
      if (isChannelRecArmed) {
        patch({ recArmed: false });
        return;
      }
      if (fourChOtherArmedCount >= availablePhysicalInputs) {
        onRecordingConflict?.(
          `La configuración actual detectó ${availablePhysicalInputs} entrada(s) física(s); desarmá otro canal.`
        );
        return;
      }
      patch({
        recArmed: true,
        inputSelect: isExternalChannelInput(state.inputSelect) ? state.inputSelect : 'mic-line',
      });
      return;
    }

    // SYNC mode
    if (isChannelRecArmed) {
      patch({
        recArmed: false,
        busLAssign: 'off',
        busRAssign: 'off',
      });
      return;
    }

    const canNatural = canAssignBusTarget(naturalSyncBus, naturalSyncTrack);
    if (!canNatural.allowed) {
      onRecordingConflict?.(
        `${canNatural.reason ?? `El BUS ${naturalSyncBus} ya está ocupado.`} Desarmá el otro canal o cambiá a 4 CH REC.`
      );
      return;
    }

    const nextExtInput = isExternalChannelInput(state.inputSelect) ? state.inputSelect : 'mic-line';
    if (naturalSyncBus === 'L') {
      patch({
        recArmed: true,
        inputSelect: nextExtInput,
        busLAssign: naturalSyncTrack as 1 | 3,
      });
    } else {
      patch({
        recArmed: true,
        inputSelect: nextExtInput,
        busRAssign: naturalSyncTrack as 2 | 4,
      });
    }
  };

  const handleSelectDevice = (nextDeviceId: string) => {
    const nextDevice = audioInputDevices.find((d) => d.deviceId === nextDeviceId);
    const maxCh = nextDevice?.isVirtual ? 1 : Math.max(1, nextDevice?.channelCount ?? 2);
    const nextCh = (Math.min(activeInputChannel, maxCh) || 1) as 1 | 2 | 3 | 4;
    if (onAudioInputChange) {
      onAudioInputChange(nextDeviceId, nextCh);
    } else {
      patch({ audioInputDeviceId: nextDeviceId, audioInputChannel: nextCh });
    }
  };

  const handleSelectPhysicalInput = (inCh: 1 | 2 | 3 | 4) => {
    if (onAudioInputChange) {
      onAudioInputChange(activeDeviceId, inCh);
    } else {
      patch({ audioInputDeviceId: activeDeviceId, audioInputChannel: inCh });
    }
  };

  return (
    <section
      aria-label={`Canal ${state.id}`}
      style={{
        borderColor: 'var(--case-face-divider)',
        color: 'var(--case-face-ink)',
      }}
      className="flex flex-col items-center justify-between px-1.5 py-1 border-r last:border-r-0 min-w-[132px]"
    >
      {/* Header strip + Armed status text */}
      <div
        style={{ borderColor: 'var(--case-face-divider)' }}
        className="w-full flex items-center justify-between pb-0.5 mb-0.5 border-b"
      >
        <span
          style={{ color: 'var(--case-face-ink)' }}
          className="font-display font-bold text-[11px] tracking-wider"
        >
          CH {state.id}
        </span>
        <div className="flex items-center gap-1 text-[8.5px] font-mono tabular-nums">
          {(isCustomPreamp || isCustomEq) && (
            <span
              style={{
                backgroundColor: 'var(--case-accent-2)',
                color: 'var(--case-accent-2-ink)',
                borderColor: 'var(--case-border)',
              }}
              title={`PRE: ${resolvedPreamp.shortName} · EQ: ${resolvedEq.shortName}`}
              className="px-1 py-0 text-[7px] font-bold rounded-[2px] border leading-tight"
            >
              MOD
            </span>
          )}
          <span
            style={{
              color: isActivelyRecording
                ? 'var(--case-danger)'
                : isChannelRecArmed
                ? 'var(--case-accent)'
                : hasRecordedAudio
                ? 'var(--case-face-ink)'
                : 'var(--case-face-ink-muted)',
            }}
            className="font-bold"
          >
            {isActivelyRecording
              ? 'REC'
              : isChannelRecArmed
              ? `ARM P${armedTrackNumber}`
              : hasRecordedAudio
              ? 'CINTA'
              : 'VACÍO'}
          </span>
        </div>
      </div>

      {/* Independent Per-Channel Record Arm Switch */}
      <button
        type="button"
        aria-pressed={isChannelRecArmed}
        aria-label={`Activar grabación canal ${state.id}`}
        onClick={handleToggleChannelRecordArm}
        title={
          isChannelRecArmed
            ? `Desactivar grabación del Canal ${state.id} (Pista ${armedTrackNumber})`
            : syncBusConflict
            ? `${syncBusConflict} — Click para ver detalle`
            : `Activar Canal ${state.id} para grabar en Pista ${armedTrackNumber}`
        }
        style={
          isActivelyRecording
            ? {
                backgroundColor: 'var(--case-danger)',
                color: 'var(--case-danger-ink)',
                borderColor: 'var(--case-border)',
              }
            : isChannelRecArmed
            ? {
                backgroundColor: 'var(--case-danger)',
                color: 'var(--case-danger-ink)',
                borderColor: 'var(--case-border)',
              }
            : undefined
        }
        className={`w-full mb-0.5 py-0.5 px-1.5 text-[8.5px] font-display font-bold tracking-wider rounded-[3px] border-[1.5px] flex items-center justify-between gap-1 transition-colors cursor-pointer ${
          isChannelRecArmed ? '' : 'case-drawn-btn'
        }`}
      >
        <span className="flex items-center gap-1 whitespace-nowrap">
          <span
            aria-hidden="true"
            style={{
              backgroundColor: isChannelRecArmed ? 'var(--case-danger-ink)' : 'var(--case-danger)',
            }}
            className="w-2 h-2 rounded-full inline-block shrink-0"
          />
          {isActivelyRecording
            ? 'GRABANDO'
            : isChannelRecArmed
            ? 'REC ARMADO'
            : 'GRABAR'}
        </span>
        <span className="font-mono text-[8px] opacity-90 whitespace-nowrap">
          → P{armedTrackNumber}
        </span>
      </button>

      {/* DEDICATED INPUT INTERFACE & CHANNEL SELECTOR TAB (BEFORE PRE) */}
      <div
        style={{
          borderColor: 'var(--case-face-divider)',
          backgroundColor: 'rgba(0, 0, 0, 0.055)',
        }}
        className="w-full rounded-[3px] border p-1 mb-0.5 flex flex-col gap-0.5"
      >
        <div className="w-full flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 min-w-0">
            <span
              style={{
                backgroundColor: inputSignalPresent ? 'var(--case-ok)' : 'transparent',
                borderColor: inputSignalPresent ? 'var(--case-border)' : 'var(--case-ok)',
              }}
              title={
                inputSignalPresent
                  ? 'Señal de entrada física detectada'
                  : 'Sin señal física activa en esta entrada'
              }
              className="w-2 h-2 rounded-full border shrink-0 transition-colors duration-75"
            />
            <span
              style={{ color: 'var(--case-face-ink-muted)' }}
              className="text-[7px] font-display font-bold tracking-wider uppercase truncate"
            >
              PLACA · {selectedDeviceInfo.isVirtual ? 'SINTE' : `IN ${activeInputChannel}`}
            </span>
          </div>
          {onDetectAudioDevices && (!hasEnumeratedAudioDevices || (!selectedDeviceInfo.connected && !selectedDeviceInfo.isVirtual)) && (
            <button
              type="button"
              onClick={onDetectAudioDevices}
              title="Conectar y detectar canales de tu placa de audio (ej. 2 entradas)"
              className="case-drawn-btn px-1 py-0 text-[7px] font-mono font-bold whitespace-nowrap cursor-pointer leading-tight"
            >
              {hasEnumeratedAudioDevices ? 'Conectar' : 'Detectar'}
            </button>
          )}
        </div>

        {/* Sound Card / Interface Selector */}
        <select
          aria-label={`Placa de audio canal ${state.id}`}
          value={activeDeviceId}
          onChange={(e) => handleSelectDevice(e.target.value)}
          title={`Placa seleccionada: ${selectedDeviceInfo.label}`}
          className="case-select w-full px-1 py-0 text-[8px] font-mono font-semibold cursor-pointer leading-tight"
        >
          {audioInputDevices.length > 0 ? (
            audioInputDevices.map((dev) => (
              <option key={dev.deviceId} value={dev.deviceId}>
                {dev.label}
                {!dev.isVirtual && dev.connected ? ` (${dev.channelCount}in)` : ''}
              </option>
            ))
          ) : (
            <>
              <option value="default">Placa predeterminada</option>
              <option value="test-synth">Sinte de prueba interno</option>
            </>
          )}
        </select>

        {/* Physical Input Channel Selector (e.g. Entrada 1 / Entrada 2 for PreSonus AudioBox GO) */}
        <div className="w-full flex items-center gap-0.5">
          {Array.from({ length: displayedInputCount }, (_, idx) => (idx + 1) as 1 | 2 | 3 | 4).map(
            (inCh) => {
              const active = activeInputChannel === inCh;
              const unavailableOnMono =
                !selectedDeviceInfo.isVirtual &&
                selectedDeviceInfo.connected &&
                inCh > selectedDeviceInfo.channelCount;
              return (
                <button
                  key={inCh}
                  type="button"
                  disabled={unavailableOnMono}
                  aria-pressed={active}
                  aria-label={`Entrada ${inCh} canal ${state.id}`}
                  onClick={() => handleSelectPhysicalInput(inCh)}
                  title={
                    unavailableOnMono
                      ? `${selectedDeviceInfo.label} reportó ${selectedDeviceInfo.channelCount} entrada(s)`
                      : `Usar Entrada física ${inCh} de ${selectedDeviceInfo.label} en CH ${state.id}`
                  }
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--case-accent)',
                          color: 'var(--case-accent-ink)',
                          borderColor: 'var(--case-border)',
                        }
                      : unavailableOnMono
                      ? {
                          backgroundColor: 'var(--case-btn-disabled-bg)',
                          color: 'var(--case-btn-disabled-ink)',
                          borderColor: 'var(--case-border-muted)',
                        }
                      : undefined
                  }
                  className={`flex-1 py-0.25 text-[7.5px] font-mono font-bold rounded-[2px] border transition-colors whitespace-nowrap ${
                    active
                      ? 'cursor-pointer'
                      : unavailableOnMono
                      ? 'cursor-not-allowed opacity-60'
                      : 'case-drawn-btn cursor-pointer'
                  }`}
                >
                  IN {inCh}
                </button>
              );
            }
          )}
        </div>

        {/* Input Select Switch (MIC/LINE - LINE - TAPE - OFF) */}
        <div
          style={{
            backgroundColor: 'var(--case-well)',
            borderColor: 'var(--case-border)',
          }}
          className="grid grid-cols-2 gap-[1.5px] w-full rounded-[3px] p-[1.5px] border-[1.5px]"
        >
          {INPUT_OPTIONS.map((opt) => {
            const active = state.inputSelect === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => patch({ inputSelect: opt.value, recArmed: state.recArmed ?? false })}
                title={
                  opt.value === 'mic-line'
                    ? 'Entrada MIC/LINE con Preamplificador Trim activo'
                    : opt.value === 'line'
                    ? 'Entrada LINE calibrada a 0 dB (bypass Trim)'
                    : opt.value === 'tape'
                    ? `Reproducción de Pista ${state.id} de la cinta`
                    : 'Canal silenciado (OFF)'
                }
                style={
                  active
                    ? opt.value === 'tape'
                      ? {
                          backgroundColor: 'var(--case-accent)',
                          color: 'var(--case-accent-ink)',
                        }
                      : opt.value === 'mic-line'
                      ? {
                          backgroundColor: 'var(--case-btn-bg)',
                          color: 'var(--case-btn-ink)',
                        }
                      : opt.value === 'line'
                      ? {
                          backgroundColor: 'var(--case-ok)',
                          color: 'var(--case-ok-ink)',
                        }
                      : {
                          backgroundColor: 'var(--case-accent-2)',
                          color: 'var(--case-accent-2-ink)',
                        }
                    : { color: 'var(--case-well-muted)' }
                }
                className="py-0.25 text-[7.5px] font-display font-bold tracking-wider rounded-[2px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {isChannelRecArmed && (state.fader <= 0.01 || (recordingMode === 'sync' && masterFaderZero)) && (
          <span
            style={{ color: 'var(--case-accent)' }}
            className="text-[7px] font-mono text-center leading-tight font-semibold"
          >
            {state.fader <= 0.01 ? 'Subí Fader CH para grabar' : 'Subí MASTER para grabar'}
          </span>
        )}
      </div>

      {/* PREAMP MODULE SELECTOR + TRIM + OVERLOAD LED */}
      <div
        style={{ borderColor: 'var(--case-face-divider)' }}
        className="w-full py-0.5 border-y flex flex-col gap-0.5"
      >
        <div className="w-full flex items-center gap-1">
          <span
            style={{ color: isCustomPreamp ? 'var(--case-accent)' : 'var(--case-face-ink-muted)' }}
            className="text-[7.5px] font-display font-bold tracking-wider shrink-0"
          >
            PRE
          </span>
          <select
            aria-label={`Preamplificador canal ${state.id}`}
            value={resolvedPreamp.modelId}
            onChange={(e) => handleSelectPreampModule(e.target.value as MachineId)}
            title={`Preamplificador activo: ${resolvedPreamp.shortName} (${resolvedPreamp.releaseYear}) — Trim ${trimMaxDb} dB, OL +${overloadDb} dB`}
            style={
              isCustomPreamp
                ? {
                    borderColor: 'var(--case-accent)',
                    backgroundColor: 'var(--case-btn-bg)',
                    color: 'var(--case-btn-ink)',
                  }
                : undefined
            }
            className="case-select flex-1 min-w-0 px-1 py-0 text-[8px] font-mono font-semibold cursor-pointer leading-tight"
          >
            {preampModules.map((mod) => (
              <option key={mod.modelId} value={mod.modelId}>
                {mod.shortName} ({mod.releaseYear})
              </option>
            ))}
          </select>
        </div>

        <div className="w-full flex items-center justify-around">
          <RotaryKnob
            label={`TRIM ${trimMaxDb}`}
            value={state.inputSelect === 'line' ? 0 : Math.min(trimMaxDb, state.trimDb)}
            min={0}
            max={trimMaxDb}
            defaultValue={0}
            step={1}
            capColor="silver"
            size="xs"
            disabled={state.inputSelect !== 'mic-line'}
            formatValue={(v) =>
              state.inputSelect === 'line'
                ? 'LINE 0dB'
                : v === 0
                ? '0 dB'
                : `+${v.toFixed(0)} dB`
            }
            onChange={(v) => patch({ trimDb: v })}
          />

          <div className="flex flex-col items-center gap-0.5">
            <div className="flex flex-col items-center">
              <span
                aria-label={overloadLedLit ? `Sobrecarga activa +${overloadDb} dB` : 'Sin sobrecarga'}
                style={{
                  backgroundColor: overloadLedLit ? 'var(--case-danger)' : 'transparent',
                  borderColor: overloadLedLit ? 'var(--case-border)' : 'var(--case-danger)',
                }}
                className="w-2.5 h-2.5 rounded-full border-[1.5px] transition-colors duration-75"
              />
              <span
                style={{ color: 'var(--case-danger)' }}
                className="mt-0.5 text-[7px] font-display font-bold tracking-wider leading-none"
              >
                OL +{overloadDb}
              </span>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportAudioFile(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              title={`Grabar audio externo directamente en Pista ${state.id}`}
              className="case-drawn-btn px-1 py-0 text-[7.5px] font-mono font-semibold whitespace-nowrap shrink-0 cursor-pointer leading-tight"
            >
              WAV→P{state.id}
            </button>
          </div>
        </div>
      </div>

      {/* ACCESS Send / Return Insert (or Virtual Patch on TEAC 144) */}
      <div
        style={{ borderColor: 'var(--case-face-divider)' }}
        className="w-full py-0.5 border-b flex flex-col gap-0.5"
      >
        <div className="flex items-center justify-between gap-1">
          <span
            style={{ color: 'var(--case-face-ink-muted)' }}
            className="text-[7.5px] font-display font-bold tracking-wider leading-none"
          >
            {hardwareConfig.controls.hasDirectAccessJacks ? 'ACCESS INS' : 'PATCH EXT'}
          </span>
          {onOpenChannelFx && (
            <button
              type="button"
              onClick={onOpenChannelFx}
              title={`Abrir cadena FX de Canal ${state.id} en el rack inferior`}
              className={`${
                activeFxCount > 0 ? 'case-drawn-btn-accent' : 'case-drawn-btn'
              } px-1 py-0 text-[7.5px] font-mono font-bold whitespace-nowrap shrink-0 cursor-pointer leading-tight`}
            >
              FX{activeFxCount > 0 ? ` (${activeFxCount})` : ''}
            </button>
          )}
        </div>
        <select
          aria-label={`${hardwareConfig.controls.hasDirectAccessJacks ? 'Access insert' : 'Patch externo'} canal ${state.id}`}
          value={accessInsert}
          onChange={(e) => onAccessInsertChange(e.target.value as UniversalProcessorType)}
          className="case-select w-full px-1 py-0 text-[8.5px] font-mono cursor-pointer leading-tight"
        >
          {INSERT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* INDEPENDENT HARDWARE EQ MODULE SELECTOR + TOPOLOGY CONTROLS */}
      <div
        style={{ borderColor: 'var(--case-face-divider)' }}
        className="w-full py-0.5 border-b flex flex-col gap-0.5"
      >
        <div className="w-full flex items-center gap-1">
          <span
            style={{ color: isCustomEq ? 'var(--case-accent)' : 'var(--case-face-ink-muted)' }}
            className="text-[7.5px] font-display font-bold tracking-wider shrink-0"
          >
            EQ
          </span>
          <select
            aria-label={`Ecualizador canal ${state.id}`}
            value={resolvedEq.modelId}
            onChange={(e) => handleSelectEqModule(e.target.value as MachineId)}
            title={`Ecualizador activo: ${resolvedEq.shortName} (${resolvedEq.releaseYear}) — ${
              isTwoBandShelving
                ? `Baxandall ${lowShelfHz}Hz / ${Math.round(highShelfHz / 1000)}kHz ±${eqGainLimit}dB`
                : `Paramétrico ±${eqGainLimit}dB`
            }`}
            style={
              isCustomEq
                ? {
                    borderColor: 'var(--case-accent)',
                    backgroundColor: 'var(--case-btn-bg)',
                    color: 'var(--case-btn-ink)',
                  }
                : undefined
            }
            className="case-select flex-1 min-w-0 px-1 py-0 text-[8px] font-mono font-semibold cursor-pointer leading-tight"
          >
            {eqModules.map((mod) => (
              <option key={mod.modelId} value={mod.modelId}>
                {mod.shortName} ({mod.releaseYear})
              </option>
            ))}
          </select>
        </div>

        {isTwoBandShelving ? (
          <>
            <div
              style={{ color: 'var(--case-face-ink-muted)' }}
              className="text-center text-[7px] font-mono whitespace-nowrap leading-none"
            >
              BAXANDALL {lowShelfHz}Hz/{(highShelfHz / 1000).toFixed(0)}k ±{eqGainLimit}dB
            </div>
            <div className="grid grid-cols-2 gap-0.5 place-items-center py-0">
              <RotaryKnob
                label="TREBLE 10k"
                value={Math.max(-eqGainLimit, Math.min(eqGainLimit, state.eqMidHighGainDb))}
                min={-eqGainLimit}
                max={eqGainLimit}
                defaultValue={0}
                step={0.5}
                capColor="blue"
                size="xs"
                centerDetent
                formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`}
                onChange={(v) => patch({ eqMidHighGainDb: v, eqMidHighFreqHz: highShelfHz })}
              />
              <RotaryKnob
                label="BASS 100"
                value={Math.max(-eqGainLimit, Math.min(eqGainLimit, state.eqLowMidGainDb))}
                min={-eqGainLimit}
                max={eqGainLimit}
                defaultValue={0}
                step={0.5}
                capColor="blue"
                size="xs"
                centerDetent
                formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`}
                onChange={(v) => patch({ eqLowMidGainDb: v, eqLowMidFreqHz: lowShelfHz })}
              />
            </div>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-x-0.5 gap-y-0.5 place-items-center">
            <RotaryKnob
              label="HI FREQ"
              value={Math.max(midHighMinHz, Math.min(midHighMaxHz, state.eqMidHighFreqHz))}
              min={midHighMinHz}
              max={midHighMaxHz}
              defaultValue={Math.round((midHighMinHz + midHighMaxHz) / 2)}
              step={50}
              capColor="ivory"
              size="xs"
              formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}Hz`)}
              onChange={(v) => patch({ eqMidHighFreqHz: v })}
            />
            <RotaryKnob
              label={`HI ±${eqGainLimit}`}
              value={Math.max(-eqGainLimit, Math.min(eqGainLimit, state.eqMidHighGainDb))}
              min={-eqGainLimit}
              max={eqGainLimit}
              defaultValue={0}
              step={0.5}
              capColor="blue"
              size="xs"
              centerDetent
              formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`}
              onChange={(v) => patch({ eqMidHighGainDb: v })}
            />
            <RotaryKnob
              label="LO FREQ"
              value={Math.max(lowMidMinHz, Math.min(lowMidMaxHz, state.eqLowMidFreqHz))}
              min={lowMidMinHz}
              max={lowMidMaxHz}
              defaultValue={Math.round((lowMidMinHz + lowMidMaxHz) / 2)}
              step={10}
              capColor="ivory"
              size="xs"
              formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(2)}k` : `${v.toFixed(0)} Hz`)}
              onChange={(v) => patch({ eqLowMidFreqHz: v })}
            />
            <RotaryKnob
              label={`LO ±${eqGainLimit}`}
              value={Math.max(-eqGainLimit, Math.min(eqGainLimit, state.eqLowMidGainDb))}
              min={-eqGainLimit}
              max={eqGainLimit}
              defaultValue={0}
              step={0.5}
              capColor="blue"
              size="xs"
              centerDetent
              formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`}
              onChange={(v) => patch({ eqLowMidGainDb: v })}
            />
          </div>
        )}
      </div>

      {/* AUX PRE / OFF / POST + Gain (& Pan on Stereo 244) */}
      <div
        style={{ borderColor: 'var(--case-face-divider)' }}
        className="w-full py-0.5 border-b flex flex-col items-center gap-0.5"
      >
        <div
          style={{
            backgroundColor: 'var(--case-well)',
            borderColor: 'var(--case-border)',
          }}
          className="grid grid-cols-3 w-full rounded-[3px] p-[1.5px] border-[1.5px]"
        >
          {AUX_MODES.map((m) => {
            const active = state.auxMode === m.value;
            return (
              <button
                key={m.value}
                type="button"
                onClick={() => patch({ auxMode: m.value })}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--case-accent)',
                        color: 'var(--case-accent-ink)',
                      }
                    : { color: 'var(--case-well-muted)' }
                }
                className="py-0.25 text-[8px] font-display font-bold rounded-[2px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {m.label}
              </button>
            );
          })}
        </div>
        <div
          className={`grid ${isMonoAux ? 'grid-cols-1' : 'grid-cols-2'} gap-0.5 place-items-center w-full`}
        >
          <RotaryKnob
            label={isMonoAux ? 'AUX (MONO)' : 'AUX LVL'}
            value={state.auxGain}
            min={0}
            max={1}
            defaultValue={0}
            step={0.02}
            capColor="dark"
            size="xs"
            disabled={state.auxMode === 'off'}
            formatValue={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => patch({ auxGain: v })}
          />
          {!isMonoAux && (
            <RotaryKnob
              label="AUX PAN"
              value={state.auxPan}
              min={-1}
              max={1}
              defaultValue={0}
              step={0.05}
              capColor="dark"
              size="xs"
              centerDetent
              disabled={state.auxMode === 'off'}
              formatValue={(v) => (Math.abs(v) < 0.04 ? 'C' : v < 0 ? `L${Math.round(-v * 10)}` : `R${Math.round(v * 10)}`)}
              onChange={(v) => patch({ auxPan: v })}
            />
          )}
        </div>
      </div>

      {/* PAN + BUS L (1/3) & BUS R (2/4) Record Routing */}
      <div
        style={{ borderColor: 'var(--case-face-divider)' }}
        className="w-full py-0.5 border-b flex flex-col items-center gap-0.5"
      >
        <RotaryKnob
          label="PAN"
          value={state.pan}
          min={-1}
          max={1}
          defaultValue={0}
          step={0.04}
          capColor="amber"
          size="xs"
          centerDetent
          formatValue={(v) => (Math.abs(v) < 0.04 ? 'C' : v < 0 ? `L${Math.round(-v * 10)}` : `R${Math.round(v * 10)}`)}
          onChange={(v) => patch({ pan: v })}
        />

        {recordingMode === 'sync' ? (
          <div className="w-full flex flex-col gap-0.5">
            <div className="grid grid-cols-2 gap-0.5">
              <button
                type="button"
                disabled={state.busLAssign !== 1 && !canBusL1.allowed}
                title={canBusL1.reason || 'Asignar BUS L → Pista 1'}
                onClick={() => toggleBusL(1)}
                style={
                  state.busLAssign === 1
                    ? {
                        backgroundColor: 'var(--case-danger)',
                        color: 'var(--case-danger-ink)',
                        borderColor: 'var(--case-border)',
                      }
                    : canBusL1.allowed
                    ? undefined
                    : {
                        backgroundColor: 'var(--case-btn-disabled-bg)',
                        color: 'var(--case-btn-disabled-ink)',
                        borderColor: 'var(--case-border-muted)',
                      }
                }
                className={`py-0.25 text-[8px] font-mono font-bold rounded-[2px] border-[1.5px] transition-colors whitespace-nowrap ${
                  state.busLAssign === 1
                    ? 'cursor-pointer'
                    : canBusL1.allowed
                    ? 'case-drawn-btn cursor-pointer'
                    : 'cursor-not-allowed opacity-70'
                }`}
              >
                L → P1
              </button>
              <button
                type="button"
                disabled={state.busLAssign !== 3 && !canBusL3.allowed}
                title={canBusL3.reason || 'Asignar BUS L → Pista 3'}
                onClick={() => toggleBusL(3)}
                style={
                  state.busLAssign === 3
                    ? {
                        backgroundColor: 'var(--case-danger)',
                        color: 'var(--case-danger-ink)',
                        borderColor: 'var(--case-border)',
                      }
                    : canBusL3.allowed
                    ? undefined
                    : {
                        backgroundColor: 'var(--case-btn-disabled-bg)',
                        color: 'var(--case-btn-disabled-ink)',
                        borderColor: 'var(--case-border-muted)',
                      }
                }
                className={`py-0.25 text-[8px] font-mono font-bold rounded-[2px] border-[1.5px] transition-colors whitespace-nowrap ${
                  state.busLAssign === 3
                    ? 'cursor-pointer'
                    : canBusL3.allowed
                    ? 'case-drawn-btn cursor-pointer'
                    : 'cursor-not-allowed opacity-70'
                }`}
              >
                L → P3
              </button>
            </div>
            <div className="grid grid-cols-2 gap-0.5">
              <button
                type="button"
                disabled={state.busRAssign !== 2 && !canBusR2.allowed}
                title={canBusR2.reason || 'Asignar BUS R → Pista 2'}
                onClick={() => toggleBusR(2)}
                style={
                  state.busRAssign === 2
                    ? {
                        backgroundColor: 'var(--case-danger)',
                        color: 'var(--case-danger-ink)',
                        borderColor: 'var(--case-border)',
                      }
                    : canBusR2.allowed
                    ? undefined
                    : {
                        backgroundColor: 'var(--case-btn-disabled-bg)',
                        color: 'var(--case-btn-disabled-ink)',
                        borderColor: 'var(--case-border-muted)',
                      }
                }
                className={`py-0.25 text-[8px] font-mono font-bold rounded-[2px] border-[1.5px] transition-colors whitespace-nowrap ${
                  state.busRAssign === 2
                    ? 'cursor-pointer'
                    : canBusR2.allowed
                    ? 'case-drawn-btn cursor-pointer'
                    : 'cursor-not-allowed opacity-70'
                }`}
              >
                R → P2
              </button>
              <button
                type="button"
                disabled={state.busRAssign !== 4 && !canBusR4.allowed}
                title={canBusR4.reason || 'Asignar BUS R → Pista 4'}
                onClick={() => toggleBusR(4)}
                style={
                  state.busRAssign === 4
                    ? {
                        backgroundColor: 'var(--case-danger)',
                        color: 'var(--case-danger-ink)',
                        borderColor: 'var(--case-border)',
                      }
                    : canBusR4.allowed
                    ? undefined
                    : {
                        backgroundColor: 'var(--case-btn-disabled-bg)',
                        color: 'var(--case-btn-disabled-ink)',
                        borderColor: 'var(--case-border-muted)',
                      }
                }
                className={`py-0.25 text-[8px] font-mono font-bold rounded-[2px] border-[1.5px] transition-colors whitespace-nowrap ${
                  state.busRAssign === 4
                    ? 'cursor-pointer'
                    : canBusR4.allowed
                    ? 'case-drawn-btn cursor-pointer'
                    : 'cursor-not-allowed opacity-70'
                }`}
              >
                R → P4
              </button>
            </div>
          </div>
        ) : (
          <div className="case-well w-full py-1 px-1 text-center">
            <span
              style={{ color: isChannelRecArmed ? 'var(--case-danger)' : 'var(--case-well-muted)' }}
              className="text-[9px] font-mono font-bold"
            >
              {isChannelRecArmed
                ? `DIRECTO → P${state.id}`
                : fourChOtherArmedCount >= availablePhysicalInputs
                ? `MÁX ${availablePhysicalInputs} IN ACTIVO`
                : `LISTO → P${state.id}`}
            </span>
          </div>
        )}
      </div>

      {/* INDEPENDENT PER-CHANNEL MONITOR SECTION (All Models) */}
      <div
        style={{
          borderColor: 'var(--case-face-divider)',
          backgroundColor: state.monitorEnabled ? 'rgba(0, 0, 0, 0.08)' : 'rgba(0, 0, 0, 0.03)',
        }}
        className="w-full py-0.5 px-1 border-b flex items-center justify-between gap-1"
      >
        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <button
            type="button"
            aria-pressed={Boolean(state.monitorEnabled)}
            aria-label={`Activar monitoreo canal ${state.id}`}
            onClick={() => {
              const nextEnabled = !state.monitorEnabled;
              const currentLevel = state.monitorLevel ?? 0;
              patch({
                monitorEnabled: nextEnabled,
                monitorSource: state.monitorSource ?? 'channel',
                monitorLevel: nextEnabled && currentLevel <= 0.01 ? 0.75 : currentLevel,
              });
            }}
            style={
              state.monitorEnabled
                ? {
                    backgroundColor: 'var(--case-ok)',
                    color: 'var(--case-ok-ink)',
                    borderColor: 'var(--case-border)',
                  }
                : undefined
            }
            className={`w-full px-1 py-0 text-[7.5px] font-mono font-bold rounded-[2px] border transition-colors whitespace-nowrap cursor-pointer ${
              state.monitorEnabled ? '' : 'case-drawn-btn'
            }`}
          >
            {state.monitorEnabled ? 'MON ON' : 'MON OFF'}
          </button>

          <div
            style={{
              backgroundColor: 'var(--case-well)',
              borderColor: 'var(--case-border)',
            }}
            className="grid grid-cols-3 gap-[1px] w-full rounded-[3px] p-[1px] border"
          >
            {MONITOR_SOURCE_OPTIONS.map((opt) => {
              const active = (state.monitorSource ?? 'channel') === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  title={opt.title}
                  onClick={() => patch({ monitorSource: opt.value })}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--case-accent)',
                          color: 'var(--case-accent-ink)',
                        }
                      : { color: 'var(--case-well-muted)' }
                  }
                  className="py-0 text-[6.5px] font-mono font-bold rounded-[2px] transition-colors whitespace-nowrap cursor-pointer leading-tight"
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <RotaryKnob
          label="MON VOL"
          value={state.monitorLevel ?? 0}
          min={0}
          max={1}
          defaultValue={0}
          step={0.02}
          capColor="ivory"
          size="xs"
          disabled={!state.monitorEnabled}
          formatValue={(v) => `${Math.round(v * 100)}%`}
          onChange={(v) => patch({ monitorLevel: v })}
        />
      </div>

      {/* Compact Linear Fader */}
      <div className="w-full pt-0.5">
        <LinearFader
          label={`CH ${state.id}`}
          value={state.fader}
          defaultValue={0}
          compact
          onChange={(v) => patch({ fader: v })}
        />
      </div>
    </section>
  );
});
