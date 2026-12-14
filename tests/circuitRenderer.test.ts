import { describe, expect, it, vi, afterEach } from 'vitest';
import { inferStandardCircuit, parseAndRenderCircuitSpec, repairSavedCircuit, questionCircuit, renderCircuitSpecToSvg,
  validateCircuitMatchesPrompt, type CircuitSpec } from '../src/services/circuitRenderer';
import { diagramSubject, generateComprehensiveProblem, generateDetailedSolution, regenerateQuestionDiagram } from '../src/services/evaluator';
import { diagnoseSavedDiagram } from '../src/services/sceneDiagramRenderer';
import { mergeDecks, withQuestionDiagram, type Collection } from '../src/services/deckMerge';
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

const realPrompt = String.raw`某单相正弦交流电路如图所示，电源电压有效值 $U = 220\text{ V}$，频率 $f = 50\text{ Hz}$。电路中接入了一个感性负载（由电阻 $R_1 = 30\ \Omega$ 与电感 $L = 127.3\text{ mH}$ 串联组成），为了改善电路的功率因数，在感性负载两端并联了一个纯电容 $C$。已知电路总电流 $\dot{I}$ 与电压 $\dot{U}$ 的相位差为 $30^\circ$（且电流滞后于电压）。求：1... 2... 3...`;

describe('standard exam circuits from the question alone', () => {
  it('recovers the missing iPad figure with three branches, indexed labels and no invented capacitance', () => {
    const svg = questionCircuit(null, realPrompt)!;
    expect(svg).toContain('data-topology="parallel_branches"');
    expect(inferStandardCircuit(realPrompt)).toBe(svg);
    expect(repairSavedCircuit(undefined, realPrompt)).toBe(svg);
    expect(repairSavedCircuit(svg, realPrompt)).toBe(svg);
    expect(questionCircuit({topology:'parallel_branches', branches:[
      {elements:[{kind:'voltage_source'}]}, {elements:[{kind:'capacitor'}]},
    ]}, realPrompt)).toBe(svg);
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.querySelectorAll('line[y1="50"][y2="176"]')).toHaveLength(3);
    const labels = Array.from(doc.querySelectorAll('text'), el => el.textContent);
    expect(labels).toEqual(expect.arrayContaining(['U', '220V', 'R1', '30Ω', 'L', '127.3mH', 'C', 'I', 'I1', 'IC']));
    expect(doc.querySelectorAll('circle[r="1.35"]')).toHaveLength(4);
    expect(doc.querySelectorAll('tspan[dy="3.8"]')).toHaveLength(3);
    expect(svg).not.toMatch(/NaN|undefined|Infinity|\\(?:dot|Omega|text)|\d[μu]?F<|�/);
  });

  it('accepts an iron-core RL equivalent and respects explicitly assigned capacitance only', () => {
    const text = String.raw`铁心线圈（等效电阻与电感串联）并联电容 $C=40\,\mu\mathrm{F}$ 提高功率因数`;
    const spec: CircuitSpec = {topology:'parallel_branches', branches:[
      {elements:[{kind:'voltage_source'}]}, {elements:[{kind:'resistor'}, {kind:'inductor'}]},
      {elements:[{kind:'capacitor'}]},
    ]};
    expect(validateCircuitMatchesPrompt(spec, text)).toBe(true);
    expect(questionCircuit(null, text)).toContain('40μF');
    expect(questionCircuit(null, text)).not.toMatch(/\d(?:Ω|V|mH)</);
    expect(validateCircuitMatchesPrompt(spec, '铁心线圈磁路含气隙')).toBe(false);
  });

  it('does not require a transformer for DC Thevenin impedance matching', () => {
    const text = '直流戴维南等效电路，求负载获得最大功率的阻抗匹配条件';
    const spec = {topology:'thevenin_equiv'} as const;
    expect(validateCircuitMatchesPrompt(spec, text)).toBe(true);
    expect(questionCircuit(spec, text)).toContain('thevenin_equiv');
    expect(validateCircuitMatchesPrompt(spec, '变压器阻抗匹配')).toBe(false);
  });

  it.each([
    ['RL 串联，电源电压 U=24V，R=12Ω，L=10mH', ['24V','12Ω','10mH']],
    ['电阻与电容串联，电压源 U=5V，C=20μF', ['5V','20μF']],
    ['RLC 串联，电压源 U=10V，R=8Ω，L=3mH，C=6μF', ['10V','8Ω','3mH','6μF']],
  ] as const)('extracts unit-bound quantities in %s', (text, values) => {
    const svg = questionCircuit(null, text);
    expect(svg).toContain('series_loop');
    for (const value of values) expect(svg).toContain(value);
  });

  it.each(['RL串联', '电源电压 U，RC串联另接电感', 'RL串联，电压源与电流源并联',
    '电源电压 U，RL串联，C=40μF', '电源电压 U，RC串联，L=127.3mH',
    '纯电阻与电容并联，求功率因数', '电阻与电感并联，电容串联，求功率因数',
    'RL串联，电源电压 U，电感两端并联电容', '电源电压 U，开关控制 RC 串联电路',
    '三相两组Y形负载', '三相星形负载与三角形负载', '感性负载并联电容，另有电桥'])(
    'declines ambiguous or unsupported structures in %s', text => {
      expect(inferStandardCircuit(text)).toBeUndefined();
    });

  it.each(['Y', 'Y0', 'Δ'])('draws a single identified three-phase %s load', connection => {
    const svg = inferStandardCircuit(`三相 ${connection} 接法负载`);
    expect(svg).toContain('three_phase');
    expect(svg?.includes('>N<')).toBe(connection === 'Y0');
    expect(svg?.includes('data-connection="Delta"')).toBe(connection === 'Δ');
  });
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

describe('exam circuit figures', () => {
  const question: Question = { id:'q', title:'电路分析', prompt:'直流双网孔电路', difficulty:'hard',
    tags:[], keyPoints:[], modelAnswer:'' };
  const r = { kind: 'resistor', label: 'R_1' } as const;
  const source = { kind: 'voltage_source', label: 'E', polarity: '+' } as const;
  const loop: CircuitSpec = { topology: 'series_loop', left: source, top: r };
  const mesh: CircuitSpec = {
    topology: 'two_mesh', leftBranch: [source, r], middleBranch: [r], rightBranch: [{kind:'current_source'}],
    topLeft: r, topRight: r, nodeLabels: ['A','B'], branchCurrentLabels: ['I_1','I_2','I_3'],
  };
  const bridge: CircuitSpec = {
    topology: 'bridge', topLeft: r, topRight: r, bottomLeft: r, bottomRight: r,
    diagonal: [source, r], bridgeNodes: ['a','b'], inputLabel: '6A', outputLabel: '\\dot{U}_O',
  };
  const switched: CircuitSpec = { topology: 'rc_rl_switch', source, storage: {kind:'capacitor'}, r1: r, r2: r };
  const core: CircuitSpec = {
    topology: 'magnetic_circuit', turnsLabel: 'N_1', currentLabel: 'I', coreLabel: '铁心 l_1',
    airGapLabel: '\\delta', fluxLabel: '\\Phi',
  };

  it.each([
    [mesh, '双网孔直流电路，求节点电压', ['>A<','>B<','>I<','>+<','>−<']],
    [bridge, '含源电桥，求桥路输出电压', ['>6A<','>O<','>a<','>b<']],
    [switched, 'RC 电路，t=0 时开关闭合', ['S (t=0)', 'A42 42', '>C<']],
    [core, '铁心线圈磁路含气隙', ['δ','Φ','铁心','stroke-dasharray']],
  ] as const)('compiles %s and can read the saved SVG', (spec, text, labels) => {
    const svg = questionCircuit(spec, text)!;
    expect(svg).toContain('data-topology="' + spec.topology + '"');
    expect(svg).toContain('dy="3.8"');
    expect(svg).not.toMatch(/NaN|undefined|Infinity|\\dot|\\Phi/);
    for (const label of labels) expect(svg).toContain(label);
    expect(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).toBeNull();
    expect(repairSavedCircuit(svg, text)).toBe(svg);
  });

  it('supports an open bridge port, a reversed switch action and an inductive branch', () => {
    expect(parseAndRenderCircuitSpec({...bridge, diagonal: undefined})).not.toContain('M110 136H310');
    const rl = {...switched, source: {kind:'current_source'}, storage: {kind:'inductor'}, switchAction:'open', switchLabel:'K'};
    const svg = questionCircuit(rl, 'RL 电路，开关断开，求时间常数');
    expect(svg).toContain('>K<');
    expect(svg).toContain('>L<');
    expect(svg).toContain('A42 42 0 0 0');
    expect(questionCircuit(rl, 'RC 电路，开关断开')).toBeUndefined();
  });

  it.each([
    {...mesh, middleBranch: []}, {...mesh, middleBranch: [{kind:'wire'}]},
    {...mesh, leftBranch: [r,r,r]}, {topology:'two_mesh', topLeft:r, middleBranch:[r]},
    {...bridge, topLeft: undefined}, {...bridge, bottomRight: {kind:'wire'}}, {...bridge, diagonal: [null]},
    {...switched, storage: r}, {...switched, source:r}, {...switched, storage: undefined},
    {topology:'magnetic_circuit', currentLabel:'I'}, {topology:'unknown'},
  ])('rejects invalid $topology without a fabricated loop', spec => {
    expect(parseAndRenderCircuitSpec(spec)).toBeUndefined();
    expect(questionCircuit(spec, '电路分析')).toBeUndefined();
  });

  it('has no implicit series circuit in either low-level fallback', () => {
    expect(renderCircuitSpecToSvg({topology:'unknown'} as unknown as CircuitSpec)).toBe('');
    expect(renderCircuitSpecToSvg({topology:'parallel_branches', branches:[{elements:[r]}]})).toBe('');
  });

  it.each(['三相负载','变压器','变比','同名端','阻抗匹配','磁路','气隙','铁心线圈','桥路','惠斯通电桥','桥式移相',
    '开关闭合','开关断开','t = 0','换路','时间常数','并联','多支路','双回路','双网孔','节点电压','戴维南','叠加定理'])(
    'blocks an unrelated series circuit for %s', text => {
      expect(validateCircuitMatchesPrompt(loop, text)).toBe(false);
      expect(questionCircuit(loop, text)).toBeUndefined();
      expect(repairSavedCircuit(renderCircuitSpecToSvg(loop), text)).toBeUndefined();
    });

  it('rejects AC elements in resistive networks including nested branches and Thevenin spoilers', () => {
    const dc = '直流电阻电路';
    expect(questionCircuit(loop, dc)).toBeDefined();
    expect(questionCircuit({...mesh, middleBranch:[{kind:'inductor'}]}, dc)).toBeUndefined();
    expect(questionCircuit({...bridge, diagonal:[{kind:'capacitor'}]}, dc + '电桥')).toBeUndefined();
    expect(questionCircuit({topology:'parallel_branches',branches:[{elements:[r]},{elements:[{kind:'capacitor'}]}]}, dc)).toBeUndefined();
    expect(questionCircuit({topology:'phasor_diagram',phasors:[{label:'U',angleDeg:0}]}, dc)).toBeUndefined();
    expect(questionCircuit({topology:'thevenin_equiv'}, '左侧电源与右侧支路并联，用戴维南定理求负载电流')).toBeUndefined();
    expect(questionCircuit(mesh, '用戴维南定理求左侧支路电流')).toBeDefined();
    expect(questionCircuit({topology:'transformer'}, '变压器铁心磁路与变比')).toBeDefined();
  });

  it('checks star and delta connections on both sides of persistence', () => {
    for (const connection of ['Y', 'Y0', 'Delta'] as const) {
      const spec = { topology:'three_phase', connection } as const;
      const text = connection === 'Delta' ? '三相星形 Y 联结' : '三相三角形 $\\Delta$ 联结';
      expect(questionCircuit(spec, text)).toBeUndefined();
      expect(repairSavedCircuit(renderCircuitSpecToSvg(spec), text)).toBeUndefined();
      expect(questionCircuit(spec, '比较三相星形与三角形接法')).toBeDefined();
    }
    expect(repairSavedCircuit('<svg><text>Δ 联结</text></svg>', '三相星形')).toBeUndefined();
    expect(repairSavedCircuit('<svg><text>Y 联结</text></svg>', '三相三角形')).toBeUndefined();
    expect(diagnoseSavedDiagram('<svg id="sc-hatch"/>', '直流电路', 'electrical')).toEqual({
      svg: undefined, mismatchReason: '原示意图与题干结构不一致，已自动隐藏',
    });
  });

  it('redraws only from a matching structured answer and keeps the subject isolated', async () => {
    const settings = {provider:'gemini', configured:['gemini'], model:'gemini-2.5-flash'} as AppSettings;
    const q = question;
    const response = (spec: unknown) => Response.json({candidates:[{content:{parts:[{text:JSON.stringify({circuitSpec:spec})}]}}]});
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(response(mesh))
      .mockResolvedValueOnce(response(loop)).mockResolvedValueOnce(response(loop))
      .mockResolvedValueOnce(response(null)).mockResolvedValueOnce(response(null));
    try {
      expect(await regenerateQuestionDiagram(q, settings)).toContain('two_mesh');
      const body = String(fetchMock.mock.calls.at(-1)?.[1]?.body);
      expect(body).toContain('magnetic_circuit');
      expect(body).not.toContain('cart_roller');
      await expect(regenerateQuestionDiagram(q, settings)).rejects.toThrow('不一致');
      expect(String(fetchMock.mock.calls[2][1]?.body)).toContain('支路分组');
      await expect(regenerateQuestionDiagram(q, settings)).rejects.toThrow('匹配');
      expect(fetchMock).toHaveBeenCalledTimes(5);
      await expect(regenerateQuestionDiagram(q, {...settings, provider:'local'})).rejects.toThrow('在线模型');
    } finally {
      fetchMock.mockRestore();
    }
  });

  const online = {provider:'gemini', configured:['gemini'], model:'gemini-2.5-flash'} as AppSettings;
  const deck = {id:'ee', title:'电工学', description:'', category:'电工技术', icon:'', color:'', createdAt:1, questions:[]};
  const reply = (data: unknown) => Response.json({candidates:[{content:{parts:[{text:JSON.stringify(data)}]}}]});
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([mesh, {circuit:mesh}, {diagram:mesh}, {spec:mesh}])('unwraps a valid model answer without a retry', async data => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply(data));
    expect(await regenerateQuestionDiagram(question, online)).toContain('two_mesh');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries a null response once with feedback and accepts a bare topology', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply({circuitSpec:null}))
      .mockResolvedValueOnce(reply(mesh));
    expect(await regenerateQuestionDiagram(question, online)).toContain('two_mesh');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][1]?.body)).toContain('circuitSpec 为空或缺少 topology');
  });

  it.each([
    [{circuitSpec:null}, {circuitSpec:null}],
    [loop, {topology:'parallel_branches', branches:[]}],
  ])('recovers the iPad problem after two failed model answers', async (first, second) => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply(first))
      .mockResolvedValueOnce(reply(second));
    const svg = await regenerateQuestionDiagram({...question, prompt:realPrompt}, online);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(svg).toBe(questionCircuit(null, realPrompt));
    expect(svg).toContain('127.3mH');
  });

  it('accepts a bare mechanics scene after correcting missing fields', async () => {
    const q = {...question, title:'细杆碰撞', prompt:'小球撞击均质细杆'};
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply({diagramSpec:null}))
      .mockResolvedValueOnce(reply({scene:'rod_impact'}));
    expect(await regenerateQuestionDiagram(q, online)).toContain('rod_impact');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][1]?.body)).toContain('diagramSpec 为空或缺少 scene');
  });

  it('requests a structured spec and removes figure references only when no SVG was produced', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(reply({
      title:'电路分析', prompt:'如下图所示，某电路如图所示，含多条支路。如图，求电流。', circuitSpec:null,
    })).mockResolvedValueOnce(reply({title:'电路分析', prompt:realPrompt, circuitSpec:null}));
    const missing = await generateComprehensiveProblem(deck, 'random', 'hard', online);
    expect(missing.diagramSvg).toBeUndefined();
    expect(missing.prompt).toBe('某电路，含多条支路。求电流。');
    expect(String(fetchMock.mock.calls[0][1]?.body)).toContain('从11种拓扑中选最匹配的一种');
    const recovered = await generateComprehensiveProblem(deck, 'random', 'hard', online);
    expect(recovered.prompt).toBe(realPrompt);
    expect(recovered.diagramSvg).toContain('parallel_branches');
  });

  it('merges a redrawn figure independently from a concurrent walkthrough', () => {
    const base = {...question, diagramSvg:'old'};
    const revised = withQuestionDiagram(base, 'new');
    const steps = [{title:'解析'}] as Question['solutionSteps'];
    const collection = (item: Question): Collection => ({
      decks:[{id:'d', title:'电路', description:'', category:'电工', icon:'', color:'', createdAt:1, questions:[item]}],
      removed:[], stamps:[],
    });
    const remote = collection({...base, solutionSteps:steps});
    const local = collection(revised);
    for (const merged of [mergeDecks(remote,local), mergeDecks(local,remote)]) {
      expect(merged.decks[0].questions[0]).toMatchObject({diagramSvg:'new',solutionSteps:steps});
      expect(mergeDecks(merged, local)).toEqual(merged);
    }
    expect(mergeDecks(collection(question), collection(base)).decks[0].questions[0].diagramSvg).toBe('old');
  });

  it('uses the same mechanics guide and correction on initial generation and redraw', async () => {
    const q = {...question, title:'细杆碰撞', prompt:'小球撞击均质细杆'};
    expect(diagramSubject(null, q).kind).toBe('mechanics');
    expect(diagramSubject(null, {...question, title:'电桥', prompt:'求各支路电流'}).kind).toBe('electrical');
    const deck = {id:'d', title:'理论力学', description:'', category:'期末复习', icon:'', color:'', createdAt:1, questions:[]};
    const settings = {provider:'gemini', configured:['gemini'], model:'gemini-2.5-flash'} as AppSettings;
    const result = {...q, diagramSpec:{scene:'disk_impact'}};
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      Response.json({candidates:[{content:{parts:[{text:JSON.stringify(result)}]}}]}));
    try {
      const generated = await generateComprehensiveProblem(deck,'random','hard',settings);
      expect(generated.diagramSvg).toContain('rod_impact');
      expect(String(fetchMock.mock.calls[0][1]?.body)).toContain('从15种场景中选最匹配的一种');
      expect(await regenerateQuestionDiagram(q,settings)).toBe(generated.diagramSvg);
      for (const [, init] of fetchMock.mock.calls.slice(-2)) {
        expect(String(init?.body)).toContain('rotating_track_slider');
        expect(String(init?.body)).not.toContain('series_loop');
      }
    } finally {
      fetchMock.mockRestore();
    }
  });
});
