import React, { useEffect, useState } from 'react';
import { KernelTelemetrySnapshot } from '../../dsp/tape/TapeCoreKernel';
import type { EngineLiveTelemetry } from '../../engine/AudioEngine';
import { RecordingMode } from '../../machines/Machine';
import type { PortastudioHardwareConfig } from '../../machines/MachineHardwareConfig';
import { TASCAM_244_HARDWARE_CONFIG } from '../../machines/tascam244/Tascam244Config';
import { VuMeter } from './VuMeter';

interface MeterBridge244Props {
  telemetry: KernelTelemetrySnapshot;
  subscribeLiveTelemetry?: (cb: (live: EngineLiveTelemetry) => void) => () => void;
  dbxEnabled: boolean;
  recordingMode: RecordingMode;
  micConnected: boolean;
  connectedDeviceSummary?: string | null;
  availablePhysicalInputs: number;
  hasTestSynthChannel?: boolean;
  audioInputError?: string | null;
  hardwareConfig?: PortastudioHardwareConfig;
  onToggleDbx: (enabled: boolean) => void;
  onChangeRecordingMode: (mode: RecordingMode) => void;
  onConnectMicrophone: () => void;
  onDismissAudioInputError?: () => void;
  onTriggerSynthNote: (freqHz: number) => void;
}

const SYNTH_NOTES = [
  { label: 'C3', freq: 130.81 },
  { label: 'E3', freq: 164.81 },
  { label: 'G3', freq: 196.0 },
  { label: 'A3', freq: 220.0 },
  { label: 'C4', freq: 261.63 },
  { label: 'D4', freq: 293.66 },
  { label: 'E4', freq: 329.63 },
  { label: 'G4', freq: 392.0 },
];

export const MeterBridge244: React.FC<MeterBridge244Props> = React.memo(({
  telemetry,
  subscribeLiveTelemetry,
  dbxEnabled,
  recordingMode,
  micConnected,
  connectedDeviceSummary,
  availablePhysicalInputs,
  hasTestSynthChannel = false,
  audioInputError = null,
  hardwareConfig = TASCAM_244_HARDWARE_CONFIG,
  onToggleDbx,
  onChangeRecordingMode,
  onConnectMicrophone,
  onDismissAudioInputError,
  onTriggerSynthNote,
}) => {
  const [liveTelemetry, setLiveTelemetry] = useState<KernelTelemetrySnapshot>(telemetry);

  useEffect(() => {
    setLiveTelemetry(telemetry);
  }, [telemetry]);

  useEffect(() => {
    if (!subscribeLiveTelemetry) return;
    return subscribeLiveTelemetry((live) => {
      setLiveTelemetry(live.telemetry);
    });
  }, [subscribeLiveTelemetry]);

  const activeTelemetry = liveTelemetry;
  const showDbxSwitch =
    hardwareConfig.controls.hasDbxSwitch &&
    hardwareConfig.noiseReduction.system === 'dbx-type-ii';
  const isDolbyB = hardwareConfig.noiseReduction.system === 'dolby-b';
  const showFourChRec = hardwareConfig.controls.hasFourChannelRecMode;

  return (
    <div
      style={{ borderColor: 'var(--case-border)' }}
      className="machine-bridge rounded-[4px] border-[1.5px] px-2 py-1 flex flex-col gap-0.5"
    >
      {/* 4 Track VU Meters + 2 Master VU Meters */}
      <div
        style={{ borderColor: 'var(--case-border-muted)' }}
        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-1 pb-0.5 border-b"
      >
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
          {activeTelemetry.trackLevels.map((lvl, idx) => (
            <VuMeter
              key={idx}
              label={`PISTA ${idx + 1}`}
              level={lvl}
              peak={lvl > 1.05 || activeTelemetry.channelOverloadLeds[idx]}
              compact
            />
          ))}
        </div>

        <div
          style={{ borderColor: 'var(--case-border-muted)' }}
          className="flex items-center gap-1 pl-1.5 border-l shrink-0"
        >
          <VuMeter
            label="MASTER L"
            level={activeTelemetry.masterLevelL}
            peak={activeTelemetry.busOverloadL || activeTelemetry.masterLevelL > 1.08}
            compact
          />
          <VuMeter
            label="MASTER R"
            level={activeTelemetry.masterLevelR}
            peak={activeTelemetry.busOverloadR || activeTelemetry.masterLevelR > 1.08}
            compact
          />
        </div>
      </div>

      {/* Hardware Switches Bar: NR System, Recording Mode, BUS Overload LEDs */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          {showDbxSwitch ? (
            <div className="case-panel-soft flex items-center gap-1.5 px-1.5 py-0.5">
              <span
                style={{ color: 'var(--case-ink)' }}
                className="text-[9px] font-display font-bold tracking-wider whitespace-nowrap"
              >
                DBX TYPE II
              </span>
              <button
                type="button"
                onClick={() => onToggleDbx(!dbxEnabled)}
                style={
                  dbxEnabled
                    ? {
                        backgroundColor: 'var(--case-ok)',
                        color: 'var(--case-ok-ink)',
                        borderColor: 'var(--case-border)',
                      }
                    : undefined
                }
                className={`px-1.5 py-0.25 text-[9px] font-mono font-bold rounded-[2px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  dbxEnabled ? '' : 'case-drawn-btn'
                }`}
              >
                {dbxEnabled ? 'ON (NR)' : 'BYPASS'}
              </button>
            </div>
          ) : isDolbyB ? (
            <div
              className="case-panel-soft flex items-center gap-1.5 px-1.5 py-0.5"
              title="Dolby Type B integrado permanente en CATE 144: 2 encoders (grabación L/R) y 4 decoders (reproducción 1–4)"
            >
              <span
                style={{ color: 'var(--case-ink)' }}
                className="text-[9px] font-display font-bold tracking-wider whitespace-nowrap"
              >
                DOLBY B NR
              </span>
              <span
                style={{
                  backgroundColor: 'var(--case-ok)',
                  color: 'var(--case-ok-ink)',
                  borderColor: 'var(--case-border)',
                }}
                className="px-1.5 py-0.25 text-[9px] font-mono font-bold rounded-[2px] border whitespace-nowrap shrink-0"
              >
                FIJO (2 ENC / 4 DEC)
              </span>
            </div>
          ) : (
            <div className="case-panel-soft flex items-center gap-1.5 px-1.5 py-0.5">
              <span
                style={{ color: 'var(--case-ink-muted)' }}
                className="text-[9px] font-display font-bold tracking-wider whitespace-nowrap"
              >
                SIN NR INTEGRADO
              </span>
            </div>
          )}

          {/* SYNC / 4 CH REC Mode Switch */}
          <div className="case-well flex items-center gap-0.5 p-0.5">
            <button
              type="button"
              onClick={() => onChangeRecordingMode('sync')}
              style={
                recordingMode === 'sync'
                  ? {
                      backgroundColor: 'var(--case-btn-bg)',
                      color: 'var(--case-btn-ink)',
                    }
                  : { color: 'var(--case-well-muted)' }
              }
              className="px-1.5 py-0.25 text-[9px] font-display font-bold rounded-[2px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showFourChRec ? 'SYNC' : 'SYNC (MÁX 2 PISTAS)'}
            </button>
            {showFourChRec && (
              <button
                type="button"
                onClick={() => onChangeRecordingMode('four-channel')}
                title="4 CH REC: 1→1, 2→2, 3→3, 4→4 sin overdubbing; borra las 4 pistas"
                style={
                  recordingMode === 'four-channel'
                    ? {
                        backgroundColor: 'var(--case-danger)',
                        color: 'var(--case-danger-ink)',
                      }
                    : { color: 'var(--case-well-muted)' }
                }
                className="px-1.5 py-0.25 text-[9px] font-display font-bold rounded-[2px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                4 CH REC
              </button>
            )}
          </div>
        </div>

        {/* Bus Overload Indicators */}
        <div
          style={{ color: 'var(--case-ink-muted)' }}
          className="flex items-center gap-2 text-[9px] font-mono shrink-0"
        >
          <span className="flex items-center gap-1 whitespace-nowrap">
            <span
              style={{
                backgroundColor: activeTelemetry.busOverloadL ? 'var(--case-danger)' : 'transparent',
                borderColor: 'var(--case-danger)',
              }}
              className="w-2.5 h-2.5 rounded-full border-[1.5px]"
            />
            BUS L OL
          </span>
          <span className="flex items-center gap-1 whitespace-nowrap">
            <span
              style={{
                backgroundColor: activeTelemetry.busOverloadR ? 'var(--case-danger)' : 'transparent',
                borderColor: 'var(--case-danger)',
              }}
              className="w-2.5 h-2.5 rounded-full border-[1.5px]"
            />
            BUS R OL
          </span>
        </div>
      </div>

      {/* Physical Audio Interface Connection + Optional Test Synth Keys */}
      <div
        style={{ borderColor: 'var(--case-border-muted)' }}
        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 pt-0.5 border-t"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onConnectMicrophone}
            style={
              micConnected
                ? {
                    backgroundColor: 'var(--case-ok)',
                    color: 'var(--case-ok-ink)',
                    borderColor: 'var(--case-border)',
                  }
                : undefined
            }
            className={`${
              micConnected ? 'border-[1.5px] rounded-[3px]' : 'case-drawn-btn'
            } px-2 py-0.5 text-[9px] font-sans font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer max-w-[260px] truncate`}
            title={connectedDeviceSummary ?? 'Conectar o actualizar canales de la placa de audio'}
          >
            {micConnected
              ? connectedDeviceSummary ?? 'Placa Conectada'
              : 'Conectar / Detectar Placa'}
          </button>

          <span
            style={{ color: 'var(--case-ink-muted)' }}
            className="text-[9px] font-mono whitespace-nowrap"
          >
            {availablePhysicalInputs} IN físicas
          </span>
        </div>

        {hasTestSynthChannel && (
          <div className="flex items-center gap-0.5 overflow-x-auto">
            {SYNTH_NOTES.map((n) => (
              <button
                key={n.label}
                type="button"
                onMouseDown={() => onTriggerSynthNote(n.freq)}
                className="case-drawn-btn px-1.5 py-0.25 text-[9px] font-mono font-bold cursor-pointer whitespace-nowrap"
              >
                {n.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {audioInputError && (
        <div
          role="alert"
          style={{
            backgroundColor: 'var(--case-danger)',
            color: 'var(--case-danger-ink)',
            borderColor: 'var(--case-border)',
          }}
          className="text-[9.5px] font-sans font-medium px-2 py-1 rounded-[3px] border flex items-start justify-between gap-2 leading-snug"
        >
          <span>{audioInputError}</span>
          {onDismissAudioInputError && (
            <button
              type="button"
              onClick={onDismissAudioInputError}
              aria-label="Cerrar aviso de placa"
              className="text-[10px] font-mono font-bold px-1 rounded hover:opacity-80 cursor-pointer shrink-0"
            >
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  );
});
