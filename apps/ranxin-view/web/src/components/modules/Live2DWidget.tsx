import { useEffect, useRef, useState } from 'react';
import { Application, Container, ObservablePoint } from 'pixi.js';
import { Live2DModel, Cubism4InternalModel } from 'pixi-live2d-display';
import styles from './Live2DWidget.module.css';

const DEFAULT_MODEL_PATH = '/models/林翩翩/林翩翩.model3.json';

const DEFAULT_MULTIPLIER = 10;
const DEFAULT_BASE_W = 2.7;
const DEFAULT_BASE_H = 4;


export default function Live2DWidget() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<Application | null>(null);
  const modelRef = useRef<Live2DModel | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });

  const [multiplier, setMultiplier] = useState(DEFAULT_MULTIPLIER);
  const [baseW, setBaseW] = useState(DEFAULT_BASE_W);
  const [baseH, setBaseH] = useState(DEFAULT_BASE_H);
  const [modelPath, setModelPath] = useState(DEFAULT_MODEL_PATH);
  const [showDebug, setShowDebug] = useState(false);
  const [debugValues, setDebugValues] = useState({ multiplier: DEFAULT_MULTIPLIER, baseW: DEFAULT_BASE_W, baseH: DEFAULT_BASE_H, modelPath: DEFAULT_MODEL_PATH });
  const [initKey, setInitKey] = useState(0);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) return;

    let targetTop = 0;
    let rafId: number;

    const handleMouseMove = (e: MouseEvent) => {
      targetTop = e.clientY;
      if (!rafId) {
        rafId = requestAnimationFrame(updatePosition);
      }
    };

    const updatePosition = () => {
      rafId = 0;
      if (!containerRef.current) return;
      const vh = window.innerHeight;
      const widgetH = vh * 0.4;
      const offset = widgetH * 0.3;
      const minTop = 0;
      const maxTop = vh - widgetH;
      const top = Math.max(minTop, Math.min(maxTop, targetTop - offset));
      containerRef.current.style.top = `${top}px`;
    };

    window.addEventListener('mousemove', handleMouseMove);

    const w = Math.round(window.innerHeight * baseW * multiplier / 100);
    const h = Math.round(window.innerHeight * baseH * multiplier / 100);
    sizeRef.current = { width: w, height: h };

    const init = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const { width, height } = sizeRef.current;

      if (!appRef.current) {
        appRef.current = new Application({
          view: canvas,
          width,
          height,
          backgroundAlpha: 0,
          autoStart: true,
        });
      } else {
        appRef.current.renderer.resize(width, height);
      }

      try {
        if (modelRef.current) {
          appRef.current?.stage.removeChild(modelRef.current as unknown as Container);
          modelRef.current.destroy();
          modelRef.current = null;
        }

        const model = await Live2DModel.from(modelPath);
        modelRef.current = model;

        const internal = model.internalModel as Cubism4InternalModel | undefined;
        if (internal) {
          const idx = internal.coreModel.getParameterIndex('Param56');
          internal.coreModel.setParameterValueByIndex(idx, 1);
        }

        const param55Idx = internal?.coreModel.getParameterIndex('Param55');
        let param55State = false;
        canvas.addEventListener('click', () => {
          if (!internal || param55Idx === undefined) return;
          param55State = !param55State;
          internal.coreModel.setParameterValueByIndex(param55Idx, param55State ? 1 : 0);
        });

        appRef.current.stage.addChild(model as unknown as Container);
        const m = model as unknown as Container & { width: number; height: number; anchor: ObservablePoint };
        const scaleX = Math.max(width / m.width, height / m.height);
        m.scale.set(scaleX);
        m.anchor.set(0.5, 1);
        m.x = width / 2;
        m.y = height;
      } catch (e) {
        console.error('[Live2D] load error', e);
      }
    };

    init();

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      if (rafId) cancelAnimationFrame(rafId);
      if (modelRef.current) {
        modelRef.current.destroy();
        modelRef.current = null;
      }
    };
  }, [multiplier, baseW, baseH, modelPath, initKey]);

  const widgetW = baseW * multiplier;
  const widgetH = baseH * multiplier;

  const handleDebugClick = (e: React.MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    if (clickX > rect.width * 0.7) {
      setShowDebug(true);
      setDebugValues({ multiplier, baseW, baseH, modelPath });
    }
  };

  const handleDebugConfirm = () => {
    setMultiplier(debugValues.multiplier);
    setBaseW(debugValues.baseW);
    setBaseH(debugValues.baseH);
    setModelPath(debugValues.modelPath);
    setInitKey(k => k + 1);
    setShowDebug(false);
  };

  return (
    <div ref={containerRef} className={styles.container} style={{
      '--widget-w': `${widgetW}vh`,
      '--widget-h': `${widgetH}vh`,
    } as React.CSSProperties}>
      <div className={styles.panel}>
        <div className={styles.header} onClick={handleDebugClick}>LIVE 2D</div>
        <canvas ref={canvasRef} className={styles.canvas} />
        {/* Corner decorations */}
        <div className={`${styles.corner} ${styles.cornerTopLeft}`} />
        <div className={`${styles.corner} ${styles.cornerTopRight}`} />
        <div className={`${styles.corner} ${styles.cornerBottomLeft}`} />
        <div className={`${styles.corner} ${styles.cornerBottomRight}`} />
        {/* Scan line */}
        <div className={styles.scanLine} />
        {/* Side decorations */}
        <div className={`${styles.sideDecor} ${styles.sideLeft}`}>
          <div className={`${styles.sideBar} ${styles.sideBarCyan}`} />
          <div className={`${styles.sideBar} ${styles.sideBarMagenta}`} />
        </div>
        <div className={`${styles.sideDecor} ${styles.sideRight}`}>
          <div className={`${styles.sideBar} ${styles.sideBarCyan}`} />
          <div className={`${styles.sideBar} ${styles.sideBarMagenta}`} />
        </div>
        {/* Footer */}
        <div className={styles.footer}>
          <span>v2.77</span>
          <span className={styles.online}>● ONLINE</span>
        </div>
      </div>

      {/* Debug Modal */}
      {showDebug && (
        <div className={styles.debugOverlay} onClick={() => setShowDebug(false)}>
          <div className={styles.debugModal} onClick={e => e.stopPropagation()}>
            <div className={styles.debugTitle}>Debug Settings</div>
            <label className={styles.debugLabel}>
              WIDGET_MULTIPLIER
              <input
                type="number"
                value={debugValues.multiplier}
                onChange={e => setDebugValues(v => ({ ...v, multiplier: Number(e.target.value) }))}
                className={styles.debugInput}
              />
            </label>
            <label className={styles.debugLabel}>
              WIDGET_BASE_W
              <input
                type="number"
                step="0.1"
                value={debugValues.baseW}
                onChange={e => setDebugValues(v => ({ ...v, baseW: Number(e.target.value) }))}
                className={styles.debugInput}
              />
            </label>
            <label className={styles.debugLabel}>
              WIDGET_BASE_H
              <input
                type="number"
                step="0.1"
                value={debugValues.baseH}
                onChange={e => setDebugValues(v => ({ ...v, baseH: Number(e.target.value) }))}
                className={styles.debugInput}
              />
            </label>
            <label className={styles.debugLabel}>
              MODEL_PATH
              <input
                type="text"
                value={debugValues.modelPath}
                onChange={e => setDebugValues(v => ({ ...v, modelPath: e.target.value }))}
                className={styles.debugInput}
                style={{ textAlign: 'left', width: '160px' }}
              />
            </label>
            <div className={styles.debugButtons}>
              <button onClick={() => setShowDebug(false)} className={styles.debugBtn}>Cancel</button>
              <button onClick={handleDebugConfirm} className={styles.debugBtn}>Confirm</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
