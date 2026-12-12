import { describe, expect, it, vi, afterEach } from 'vitest';
import { parseAndRenderCircuitSpec, repairSavedCircuit, questionCircuit, renderCircuitSpecToSvg } from '../src/services/circuitRenderer';
import { generateDetailedSolution } from '../src/services/evaluator';
import type { AppSettings, Question } from '../src/types';

describe('circuitRenderer deterministic electrical SVG compiler', () => {
  it('renders all 7 electrical topologies cleanly with math subscripts', () => {
    const specs = [
      {
        topology: 'series_loop',
        title: '单回路 KVL 分析',
        left: { kind: 'current_source', label: 'I_S', value: '2A', polarity: 'up' },
        top: { kind: 'resistor', label: 'R', value: '3Ω' },
        right: { kind: 'voltage_source', label: 'E', value: '10V', polarity: '-' },
        loopCurrentLabel: 'I = 2A',
        portVoltageLabel: 'U_ab',
        portLabels: ['a', 'b'],
      },
      {
        topology: 'parallel_branches',
        title: '并联电容功率因数补偿',
        totalCurrentLabel: '\\dot{I}',
        branches: [
          { elements: [{ kind: 'voltage_source', label: '\\dot{U}' }] },
          { elements: [{ kind: 'resistor', label: 'R' }, { kind: 'inductor', label: 'L' }], currentLabel: '\\dot{I}_1' },
          { elements: [{ kind: 'capacitor', label: 'C' }], currentLabel: '\\dot{I}_C' },
        ],
      },
      {
        topology: 'thevenin_equiv',
        title: '戴维南等效电路',
        edLabel: 'E_d=9V',
        rdLabel: 'R_d=57Ω',
        loadLabel: 'R_L=33Ω',
        loadVoltageLabel: 'U=3.3V',
      },
      {
        topology: 'phasor_diagram',
        title: 'RC 移相半圆相量图',
        semicircle: true,
        phasors: [
          { label: '\\dot{U}_i', angleDeg: 0, magnitude: 1, color: 'green' },
          { label: '\\dot{U}_R', angleDeg: 35, magnitude: 0.82, color: 'red' },
        ],
        angleArcs: [{ fromDeg: 0, toDeg: 35, label: 'φ' }],
      },
      {
        topology: 'three_phase',
        title: '三相四线制 Y0 负载',
        connection: 'Y0',
        neutralBroken: true,
        phaseLabels: ['R_1', 'R_2', 'R_3'],
      },
      {
        topology: 'transformer',
        title: '变压器阻抗匹配',
        sourceLabel: 'E=120V',
        r0Label: 'R_0=800Ω',
        secondaryLoadLabel: 'R_L=8Ω',
        reflectedLabel: "R_L' = K²R_L = 800Ω",
      },
      {
        topology: 'power_balance',
        title: '功率平衡校验',
        sources: [{ label: '电压源 E', value: '发出 20W' }],
        loads: [
          { label: '电阻 R', value: '吸收 12W' },
          { label: '电流源 Is', value: '吸收 8W' },
        ],
        footerNote: 'ΣP发 = 20W = ΣP吸',
      },
    ];

    for (const spec of specs) {
      const svg = parseAndRenderCircuitSpec(spec);
      expect(svg).toBeDefined();
      expect(svg).toContain('<svg ');
      expect(svg).toContain('</svg>');
    }
  });

  it('normalizes space-style \\dot, \\circ, duplicate label/value, and keeps phasors inside bounds', () => {
    const parallelSvg = parseAndRenderCircuitSpec({
      topology: 'parallel_branches',
      title: '测试 U_ab 下标与重复标签去重',
      branches: [
        { elements: [{ kind: 'resistor', label: 'R', value: 'R' }], currentLabel: '\\dot I_1' },
        { elements: [{ kind: 'capacitor', label: 'C', value: 'C' }], currentLabel: '\\dot I_2' },
      ],
    })!;
    expect(parallelSvg).not.toContain('\\dot');
    expect(parallelSvg).not.toContain('C = C');
    expect(parallelSvg).not.toContain('U_ab');

    const phasorSvg = parseAndRenderCircuitSpec({
      topology: 'phasor_diagram',
      title: '半圆相量图自适应缩放',
      semicircle: true,
      phasors: [
        { label: '\\dot U_i', angleDeg: 0, magnitude: 1 },
        { label: '\\dot U_O', angleDeg: 90, magnitude: 1 },
      ],
      angleArcs: [{ fromDeg: 0, toDeg: 90, label: 'φ=90^\\circ' }],
    })!;
    expect(phasorSvg).not.toContain('\\circ');
    expect(phasorSvg).toContain('90°');
  });
});

describe('generateDetailedSolution discipline routing & anti-mechanics-leakage guard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses electrical circuitSpec guide and blocks fbdSpec mechanics shapes on electrical questions', async () => {
    let capturedBody = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        capturedBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        steps: [
                          {
                            title: '单回路电流锁定',
                            scope: 'system',
                            targetObject: '单回路电路',
                            intuition: '恒流源决定回路电流。',
                            derivation: 'I = I_S = 2A',
                            keyEquations: ['$$I = I_S = 2\\\\text{ A}$$'],
                            // Even if an LLM mistakenly tries to emit fbdSpec, electrical mode must ignore it!
                            fbdSpec: { bodyShape: 'cart_roller', bodyLabel: 'Loop' },
                            circuitSpec: {
                              topology: 'series_loop',
                              title: '单回路电路图',
                              left: { kind: 'current_source', label: 'I_S', value: '2A' },
                              top: { kind: 'resistor', label: 'R', value: '3Ω' },
                              right: { kind: 'voltage_source', label: 'E', value: '10V', polarity: '-' },
                            },
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    const eeQuestion: Question = {
      id: 'ee-test-1',
      title: '【第1章·参考方向与功率平衡】理想电流源与电压源串联',
      prompt: '已知理想电流源 $I_S=2\\text{ A}$，电阻 $R=3\\text{ }\\Omega$，理想电压源 $E=10\\text{ V}$。',
      difficulty: 'easy',
      tags: ['第1章', '电路'],
      keyPoints: [],
      modelAnswer: 'I = 2A',
    };

    const settings: AppSettings = {
      provider: 'gemini',
      configured: ['gemini'],
      model: 'gemini-2.5-flash',
      strictness: 'standard',
      speechLang: 'zh-CN',
      autoSpeakFeedback: false,
      speechRate: 1,
      theme: 'light',
      questionsPerRound: 3,
    };

    const steps = await generateDetailedSolution(eeQuestion, settings, {
      title: '电工技术（上册）期末核心复习大题库',
      category: '电工技术 · 期末复习',
    });

    expect(capturedBody).toContain('circuitSpec');
    expect(capturedBody).not.toContain('cart_roller');
    expect(steps).toHaveLength(1);
    expect(steps[0].fbdSvg).toContain('<svg ');
    expect(steps[0].fbdSvg).toContain('单回路电路图');
    // Must NEVER contain the mechanics cart/roller label
    expect(steps[0].fbdSvg).not.toContain('Loop');
  });
});

// Exercise the existing desktop API fixtures, independently of browser login.
vi.hoisted(() => {
  vi.stubEnv('PROD',true);
  vi.stubGlobal('location',new URL('http://localhost:5173'));
});

describe('AI circuit completeness',()=>{
  const text = 'RLC 串联电路，已知正弦交流电源电压 u(t)，求谐振频率';
  const empty = {topology:'series_loop',title:'RLC 串联谐振与选频电路'} as const;
  it('rebuilds the same four elements for a new or previously saved empty loop',()=>{
    const svg = questionCircuit(empty,text);
    expect(svg).toContain('<circle');
    for (const label of ['R','L','C']) expect(svg).toContain('>'+label+'<');
    expect(repairSavedCircuit(renderCircuitSpecToSvg(empty),text)).toEqual(svg);
    expect(repairSavedCircuit(svg,text)).toEqual(svg);
    expect(questionCircuit({...empty,top:{kind:'resistor'},left:{kind:'voltage_source'}},text)).toEqual(svg);
  });
  it('does not guess components for ambiguous problems',()=>{
    expect(repairSavedCircuit(renderCircuitSpecToSvg(empty),text+'，另有并联支路')).toBeUndefined();
    expect(questionCircuit(empty,'分析电路')).toBeUndefined();
  });
  it.each([
    {topology:'series_loop',top:{kind:'wire'}},
    {topology:'series_loop',top:{kind:'invalid'},left:{kind:'resistor'}},
    {topology:'parallel_branches',branches:[{elements:[]},{elements:[{kind:'resistor'}]}]},
    {topology:'phasor_diagram',phasors:[{label:'U'}]},
    {topology:'three_phase',connection:'bad'},
    {topology:'power_balance',sources:[],loads:[]},
  ])('rejects incomplete $topology',spec=>expect(parseAndRenderCircuitSpec(spec)).toBeUndefined());
  it('connects all delta branches and names each load',()=>{
    const svg = parseAndRenderCircuitSpec({topology:'three_phase',connection:'Delta',phaseLabels:['Za','Zb','Zc']});
    for (const name of ['Za','Zb','Zc']) expect(svg).toContain(name);
    expect(svg).toContain('M302 173V150');
  });
});
