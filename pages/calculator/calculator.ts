// pages/calculator/calculator.ts — 炫酷计算器（深色新拟态 + 按键音效）

interface KeyItem {
  label: string;
  value: string;
  type: 'num' | 'op' | 'fn' | 'eq';
  wide?: boolean;
}

// 云托管后端地址
const API_BASE = 'https://express-eaeg-366368-4-1252298930.sh.run.tcloudbase.com';

// ---------- 音效：复用单个 InnerAudioContext，短音频每次 stop+play ----------
const tapAudio = wx.createInnerAudioContext();
tapAudio.src = '/assets/sounds/tap.wav';
tapAudio.volume = 1;
let audioReady = false;

function warmUpAudio(): void {
  try {
    tapAudio.play();   // 首次播放触发解码，消除首次按键延迟
    tapAudio.stop();
    audioReady = true;
  } catch (e) {
    audioReady = false;
  }
}

function playTap(): void {
  try {
    if (!audioReady) warmUpAudio();
    tapAudio.stop();
    tapAudio.seek(0);
    tapAudio.play();
  } catch (e) {
    // 音频失败不影响计算功能
  }
}

// ---------- 表达式求值（调度场算法，不依赖 eval） ----------
const OPS: string[] = ['+', '-', '*', '/'];

function isNumberToken(t: string): boolean {
  return /^-?\d+(\.\d+)?$/.test(t) || /^-?\d*\.\d+$/.test(t);
}

function evaluate(raw: string): number {
  const s = raw.replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/');
  const tokens: string[] = [];
  let num = '';

  // 1) 分词，支持开头/运算符后的负号（一元负号）
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (/[0-9.]/.test(ch)) {
      num += ch;
      continue;
    }
    if (ch === '-' && num === '' &&
        (tokens.length === 0 || OPS.indexOf(tokens[tokens.length - 1]) >= 0)) {
      num = '-';
      continue;
    }
    if (OPS.indexOf(ch) >= 0) {
      if (num) { tokens.push(num); num = ''; }
      tokens.push(ch);
      continue;
    }
    throw new Error('invalid char');
  }
  if (num) tokens.push(num);

  // 2) 校验每个 token：1..2 / '.' / '-' 都会在这里被拦下
  for (let i = 0; i < tokens.length; i++) {
    let t = tokens[i];
    if (/^-?\d+\.$/.test(t)) t += '0';   // '1.' -> '1.0'
    tokens[i] = t;
    if (!isNumberToken(t) && OPS.indexOf(t) < 0) throw new Error('bad token');
  }

  // 3) 中缀转后缀（乘除优先于加减）
  const prec: { [key: string]: number } = { '+': 1, '-': 1, '*': 2, '/': 2 };
  const out: string[] = [];
  const stack: string[] = [];
  for (const t of tokens) {
    if (isNumberToken(t)) {
      out.push(t);
    } else {
      while (stack.length && prec[stack[stack.length - 1]] >= prec[t]) {
        out.push(stack.pop() as string);
      }
      stack.push(t);
    }
  }
  while (stack.length) out.push(stack.pop() as string);

  // 4) 后缀求值
  const vals: number[] = [];
  for (const t of out) {
    if (isNumberToken(t)) {
      vals.push(Number(t));
      continue;
    }
    if (vals.length < 2) throw new Error('bad expr');
    const b = vals.pop() as number;
    const a = vals.pop() as number;
    if (t === '+') vals.push(a + b);
    else if (t === '-') vals.push(a - b);
    else if (t === '*') vals.push(a * b);
    else if (t === '/') {
      if (b === 0) throw new Error('divide by zero');
      vals.push(a / b);
    }
  }
  if (vals.length !== 1) throw new Error('bad expr');
  return vals[0];
}

function formatResult(n: number): string {
  if (!isFinite(n)) throw new Error('overflow');
  return String(Number(n.toPrecision(12)));  // 消除 0.30000000000000004
}

// ---------- 按键矩阵 ----------
const KEYS: KeyItem[] = [
  { label: 'AC', value: 'AC', type: 'fn' },
  { label: '±',  value: '±',  type: 'fn' },
  { label: '⌫',  value: '⌫',  type: 'fn' },
  { label: '÷',  value: '÷',  type: 'op' },
  { label: '7', value: '7', type: 'num' },
  { label: '8', value: '8', type: 'num' },
  { label: '9', value: '9', type: 'num' },
  { label: '×', value: '×', type: 'op' },
  { label: '4', value: '4', type: 'num' },
  { label: '5', value: '5', type: 'num' },
  { label: '6', value: '6', type: 'num' },
  { label: '−', value: '−', type: 'op' },
  { label: '1', value: '1', type: 'num' },
  { label: '2', value: '2', type: 'num' },
  { label: '3', value: '3', type: 'num' },
  { label: '+', value: '+', type: 'op' },
  { label: '0', value: '0', type: 'num', wide: true },
  { label: '.', value: '.', type: 'num' },
  { label: '=', value: '=', type: 'eq' }
];

Page({
  data: {
    statusBarHeight: 20,
    display: '0',
    history: '',
    isError: false,
    justEvaluated: false,
    keys: KEYS,
    cloudHistory: [] as any[],
    cloudStatus: ''
  },

  onLoad() {
    try {
      const info = wx.getSystemInfoSync();
      this.setData({ statusBarHeight: info.statusBarHeight || 20 });
    } catch (e) { /* 用默认 20px */ }
    warmUpAudio();
    this.loadCloudHistory();
  },

  loadCloudHistory() {
    wx.request({
      url: `${API_BASE}/api/history`,
      method: 'GET',
      success: (res: any) => {
        if (res.statusCode === 200 && res.data && res.data.ok) {
          this.setData({ cloudHistory: res.data.items || [], cloudStatus: '' });
        }
      },
      fail: () => {
        this.setData({ cloudStatus: '云端连接失败' });
      }
    });
  },

  saveCloudHistory(expression: string, result: string) {
    wx.request({
      url: `${API_BASE}/api/history`,
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: { expression, result },
      success: (res: any) => {
        if (res.statusCode === 200 && res.data && res.data.ok) this.loadCloudHistory();
      },
      fail: () => {}
    });
  },

  onClearCloudHistory() {
    wx.request({
      url: `${API_BASE}/api/history`,
      method: 'DELETE',
      success: () => this.loadCloudHistory(),
      fail: () => {}
    });
  },

  onUseHistory(e: any) {
    const result = e.currentTarget.dataset.result as string;
    playTap();
    this.setData({ display: result, history: '', isError: false, justEvaluated: true });
  },

  onKeyTap(e: any) {
    const value = e.currentTarget.dataset.value as string;
    playTap();           // 先播音效，保证 <100ms 感知延迟
    this.handleKey(value);
  },

  handleKey(value: string) {
    let { display, history, isError, justEvaluated } = this.data;

    if (value === 'AC') {
      this.setData({ display: '0', history: '', isError: false, justEvaluated: false });
      return;
    }
    // 错误态下只允许数字/小数点重新开始，其余需先 AC
    if (isError) {
      if (!/^[0-9.]$/.test(value)) return;
      display = '0';
      history = '';
      isError = false;
    }
    if (value === '⌫') {
      const next = display.slice(0, -1);
      this.setData({ display: next === '' ? '0' : next, justEvaluated: false });
      return;
    }
    if (value === '±') {
      this.setData({
        display: display.charAt(0) === '-' ? display.slice(1) : '-' + display,
        justEvaluated: false
      });
      return;
    }
    if (value === '=') {
      try {
        const result = formatResult(evaluate(display));
        this.setData({ history: display + ' =', display: result, justEvaluated: true });
        this.saveCloudHistory(display, result);
      } catch (err) {
        this.setData({ history: display, display: 'Error', isError: true, justEvaluated: false });
      }
      return;
    }

    // 数字 / 小数点 / 运算符
    const isDigitOrDot = /^[0-9.]$/.test(value);
    if (justEvaluated) {
      if (isDigitOrDot) {
        display = value === '.' ? '0.' : value;
      } else {
        history = '';
        display = display + value;  // 结果上继续运算
      }
      justEvaluated = false;
    } else {
      if (display === '0') {
        display = isDigitOrDot ? (value === '.' ? '0.' : value) : display + value;
      } else {
        display = display + value;
      }
    }
    this.setData({ display, history, justEvaluated });
  }
});
