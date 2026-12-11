(() => {
  const STORAGE_KEY = 'mujian-subscription-v1';

  const PLANS = [
    {
      id: 'starter',
      code: '01',
      name: '基础版 Starter',
      tagline: '适合个人开发者与轻量原型验证',
      monthlyPrice: 29,
      yearlyPrice: 23,
      quota: '1,000 次 / 日',
      features: [
        '剧集目录与详情查询接口',
        '每日 1,000 次 API 调用额度',
        '标准速率限制（10 QPS）',
        '社区工单技术支持',
      ],
    },
    {
      id: 'pro',
      code: '02',
      name: '专业版 Pro',
      tagline: '适合正式上线的短剧应用与小程序',
      monthlyPrice: 99,
      yearlyPrice: 79,
      quota: '10,000 次 / 日',
      recommended: true,
      features: [
        '包含基础版全部能力',
        '每日 10,000 次 API 调用额度',
        '视频播放鉴权与临时取址接口',
        '高并发通道（50 QPS）与优先支持',
      ],
    },
    {
      id: 'enterprise',
      code: '03',
      name: '企业版 Enterprise',
      tagline: '适合高并发商业平台与定制化接入',
      monthlyPrice: 299,
      yearlyPrice: 239,
      quota: '100,000 次 / 日',
      features: [
        '包含专业版全部能力',
        '每日 100,000 次 API 调用额度',
        '独立并发配额与 Webhook 回调',
        '专属技术对接与 99.9% SLA 保障',
      ],
    },
  ];

  const PAYMENT_METHODS = [
    { id: 'wechat', label: '微信支付', desc: '预留扫码 / JSAPI 接入' },
    { id: 'alipay', label: '支付宝', desc: '预留电脑网站 / H5 接入' },
    { id: 'stripe', label: '国际银行卡 (Stripe)', desc: '预留 Stripe Checkout 接入' },
  ];

  /**
   * 支付接入预留适配器（window.MujianPaymentAdapter）
   * 接入真实支付时，可替换为后端接口调用：
   * 1. createOrder:    POST /api/subscriptions/orders
   * 2. processPayment: 拉起微信/支付宝/Stripe收银台并轮询 GET /api/subscriptions/orders/:orderId
   * 3. issueApiKey:    支付回调确认后由服务端签发并返回 API Key
   */
  const defaultPaymentAdapter = {
    mode: 'mock',

    async createOrder({ plan, cycle, method, amount }) {
      // TODO: 接入真实后端时替换为 window.MujianAPI.request('/api/subscriptions/orders', { planId: plan.id, cycle, method })
      await delay(300);
      return {
        orderId: 'ORD_' + Date.now() + '_' + randomHex(6).toUpperCase(),
        planId: plan.id,
        planName: plan.name,
        cycle,
        method,
        amount,
        currency: 'CNY',
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
    },

    async processPayment(order) {
      // TODO: 接入真实支付网关时，在此拉起收银台/跳转 checkoutUrl，并等待支付回调确认
      await delay(800);
      return {
        ...order,
        status: 'paid',
        paidAt: new Date().toISOString(),
      };
    },

    async issueApiKey(paidOrder) {
      // TODO: 接入真实后端时，API Key 必须由服务端生成并持久化，前端仅负责展示一次或脱敏展示
      await delay(300);
      const prefix = paidOrder.planId === 'enterprise' ? 'mj_ent_' : paidOrder.planId === 'pro' ? 'mj_pro_' : 'mj_live_';
      const key = prefix + randomHex(24);
      const days = paidOrder.cycle === 'yearly' ? 365 : 30;
      const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      return {
        apiKey: key,
        planId: paidOrder.planId,
        planName: paidOrder.planName,
        cycle: paidOrder.cycle,
        amount: paidOrder.amount,
        orderId: paidOrder.orderId,
        method: paidOrder.method,
        issuedAt: paidOrder.paidAt,
        expiresAt,
        mode: this.mode,
      };
    },
  };

  if (!window.MujianPaymentAdapter) {
    window.MujianPaymentAdapter = defaultPaymentAdapter;
  }

  let currentCycle = 'monthly';
  let keyVisible = false;
  let activeSubscription = loadSubscription();

  const cardsEl = document.getElementById('pricing-cards');
  const toggleBtns = document.querySelectorAll('.billing-toggle button');
  const panelEl = document.getElementById('apikey-panel');
  const activePlanNameEl = document.getElementById('active-plan-name');
  const activePlanMetaEl = document.getElementById('active-plan-meta');
  const apikeyDisplayEl = document.getElementById('apikey-display');
  const apikeyCurlEl = document.getElementById('apikey-curl');
  const toggleKeyBtn = document.getElementById('toggle-key-btn');
  const copyKeyBtn = document.getElementById('copy-key-btn');
  const resetSubBtn = document.getElementById('reset-sub-btn');
  const paymentModeNoteEl = document.getElementById('payment-mode-note');

  const modal = document.getElementById('modal');
  const modalOverline = document.getElementById('modal-overline');
  const modalTitle = document.getElementById('modal-title');
  const modalBody = document.getElementById('modal-body');
  const modalClose = modal?.querySelector('.close');

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function randomHex(length) {
    const bytes = new Uint8Array(Math.ceil(length / 2));
    if (window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, length);
  }

  function maskKey(key) {
    if (!key || key.length <= 14) return key || '';
    return key.slice(0, 10) + '••••••••••••••••' + key.slice(-4);
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
    } catch {
      return iso || '';
    }
  }

  function loadSubscription() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSubscription(sub) {
    activeSubscription = sub;
    try {
      if (sub) localStorage.setItem(STORAGE_KEY, JSON.stringify(sub));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage quota or private mode errors.
    }
  }

  function getAmount(plan, cycle) {
    return cycle === 'yearly' ? plan.yearlyPrice * 12 : plan.monthlyPrice;
  }

  function getDisplayPrice(plan, cycle) {
    return cycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice;
  }

  async function copyText(text, button) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const input = document.createElement('textarea');
      input.value = text;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
    }
    if (button) {
      const prev = button.textContent;
      button.textContent = '已复制';
      setTimeout(() => { button.textContent = prev; }, 1600);
    }
  }

  function renderPlans() {
    if (!cardsEl) return;
    cardsEl.replaceChildren();

    PLANS.forEach((plan) => {
      const card = document.createElement('article');
      card.className = 'pricing-card' + (plan.recommended ? ' is-recommended' : '');

      const head = document.createElement('div');
      head.className = 'pricing-card-head';

      const code = document.createElement('span');
      code.className = 'pricing-code';
      code.textContent = plan.code;
      head.appendChild(code);

      if (plan.recommended) {
        const tag = document.createElement('span');
        tag.className = 'pricing-badge';
        tag.textContent = '推荐方案';
        head.appendChild(tag);
      }

      const title = document.createElement('h2');
      title.textContent = plan.name;

      const tagline = document.createElement('p');
      tagline.className = 'pricing-tagline';
      tagline.textContent = plan.tagline;

      const priceWrap = document.createElement('div');
      priceWrap.className = 'pricing-price';
      const unitPrice = getDisplayPrice(plan, currentCycle);
      const totalAmount = getAmount(plan, currentCycle);
      const amountStrong = document.createElement('strong');
      amountStrong.textContent = '¥' + unitPrice;
      const periodSpan = document.createElement('span');
      periodSpan.textContent = '/ 月';
      priceWrap.append(amountStrong, periodSpan);

      const billingNote = document.createElement('p');
      billingNote.className = 'pricing-billing-note';
      billingNote.textContent = currentCycle === 'yearly'
        ? `按年结算 ¥${totalAmount} / 年 · 额度 ${plan.quota}`
        : `按月结算 ¥${totalAmount} / 月 · 额度 ${plan.quota}`;

      const list = document.createElement('ul');
      list.className = 'pricing-features';
      plan.features.forEach((item) => {
        const li = document.createElement('li');
        li.textContent = item;
        list.appendChild(li);
      });

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = plan.recommended ? 'checkout-button' : 'pricing-select-btn';
      const isCurrent = activeSubscription?.planId === plan.id && activeSubscription?.cycle === currentCycle;
      btn.textContent = isCurrent ? '当前套餐（再次订阅）' : '立即订阅';
      btn.addEventListener('click', () => openCheckoutModal(plan));

      card.append(head, title, tagline, priceWrap, billingNote, list, btn);
      cardsEl.appendChild(card);
    });
  }

  function renderActiveSubscription() {
    if (!panelEl) return;
    if (!activeSubscription) {
      panelEl.hidden = true;
      return;
    }
    panelEl.hidden = false;
    activePlanNameEl.textContent = activeSubscription.planName;
    const cycleLabel = activeSubscription.cycle === 'yearly' ? '按年订阅' : '按月订阅';
    activePlanMetaEl.textContent = `${cycleLabel} · 订单号 ${activeSubscription.orderId} · 有效期至 ${formatDate(activeSubscription.expiresAt)}`;
    apikeyDisplayEl.textContent = keyVisible ? activeSubscription.apiKey : maskKey(activeSubscription.apiKey);
    toggleKeyBtn.textContent = keyVisible ? '隐藏 Key' : '显示完整 Key';

    const apiBase = window.mujianConfig?.apiBaseUrl || 'https://stminiapp-production.up.railway.app';
    const exampleKey = keyVisible ? activeSubscription.apiKey : maskKey(activeSubscription.apiKey);
    apikeyCurlEl.textContent = `curl -H "X-API-Key: ${exampleKey}" \\\n  "${apiBase}/api/dramas"`;

    if (paymentModeNoteEl) {
      paymentModeNoteEl.textContent = activeSubscription.mode === 'mock'
        ? '当前为支付接入预留演示模式，接入真实支付网关后将由服务端签发正式 Key。'
        : '当前订阅已通过线上支付验证生效。';
    }
  }

  function openCheckoutModal(plan) {
    if (!modal || !modalBody) return;
    const amount = getAmount(plan, currentCycle);
    const cycleText = currentCycle === 'yearly' ? '按年订阅（12 个月）' : '按月订阅（1 个月）';
    let selectedMethod = PAYMENT_METHODS[0].id;

    modalOverline.textContent = 'CHECKOUT / 订阅确认';
    modalTitle.textContent = `订阅 ${plan.name}`;
    modalBody.replaceChildren();

    const orderBox = document.createElement('div');
    orderBox.className = 'order-box';
    const rows = [
      ['订阅套餐', plan.name],
      ['计费周期', cycleText],
      ['调用额度', plan.quota],
      ['应付金额', `¥${amount}`, true],
    ];
    rows.forEach(([label, value, isPrice]) => {
      const row = document.createElement('div');
      const k = document.createElement('span');
      k.textContent = label;
      const v = document.createElement('strong');
      v.textContent = value;
      if (isPrice) v.className = 'price';
      row.append(k, v);
      orderBox.appendChild(row);
    });

    const methodTitle = document.createElement('p');
    methodTitle.className = 'payment-section-title';
    methodTitle.textContent = '选择支付方式（已预留支付网关接入）';

    const methodList = document.createElement('div');
    methodList.className = 'payment-methods';

    PAYMENT_METHODS.forEach((m, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'payment-method-item' + (index === 0 ? ' selected' : '');
      btn.dataset.method = m.id;
      const name = document.createElement('strong');
      name.textContent = m.label;
      const desc = document.createElement('small');
      desc.textContent = m.desc;
      btn.append(name, desc);
      btn.addEventListener('click', () => {
        selectedMethod = m.id;
        methodList.querySelectorAll('.payment-method-item').forEach((el) => {
          el.classList.toggle('selected', el === btn);
        });
      });
      methodList.appendChild(btn);
    });

    const statusEl = document.createElement('p');
    statusEl.className = 'payment-status';
    statusEl.setAttribute('aria-live', 'polite');

    const note = document.createElement('div');
    note.className = 'demo-disclosure';
    note.textContent = window.MujianPaymentAdapter.mode === 'mock'
      ? '提示：当前未配置真实支付商户参数，点击“确认支付并获取 API Key”将走预留支付适配器模拟完成支付并签发演示 API Key。'
      : '点击确认后将拉起支付流程，支付成功后自动签发专属 API Key。';

    const payBtn = document.createElement('button');
    payBtn.type = 'button';
    payBtn.className = 'checkout-button';
    payBtn.textContent = `确认支付 ¥${amount} 并获取 API Key`;

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'back-button';
    cancelBtn.textContent = '取消';
    cancelBtn.addEventListener('click', () => modal.close());

    payBtn.addEventListener('click', async () => {
      payBtn.disabled = true;
      cancelBtn.disabled = true;
      try {
        statusEl.textContent = '正在创建订阅订单...';
        const order = await window.MujianPaymentAdapter.createOrder({
          plan,
          cycle: currentCycle,
          method: selectedMethod,
          amount,
        });

        statusEl.textContent = '正在处理支付，请稍候...';
        const paidOrder = await window.MujianPaymentAdapter.processPayment(order);
        if (paidOrder.status !== 'paid') {
          throw new Error('支付未完成，请重试');
        }

        statusEl.textContent = '支付成功，正在签发 API Key...';
        const subscription = await window.MujianPaymentAdapter.issueApiKey(paidOrder);
        saveSubscription(subscription);
        keyVisible = true;
        renderPlans();
        renderActiveSubscription();
        renderSuccessModal(subscription);
      } catch (err) {
        statusEl.textContent = err?.message || '支付处理失败，请稍后重试。';
        payBtn.disabled = false;
        cancelBtn.disabled = false;
      }
    });

    modalBody.append(orderBox, methodTitle, methodList, note, statusEl, payBtn, cancelBtn);
    modal.showModal();
  }

  function renderSuccessModal(subscription) {
    modalOverline.textContent = 'SUBSCRIPTION ACTIVE / 订阅成功';
    modalTitle.textContent = '您的 API Key 已签发';
    modalBody.replaceChildren();

    const icon = document.createElement('div');
    icon.className = 'success-icon';
    icon.textContent = '✓';

    const title = document.createElement('p');
    title.className = 'success-title';
    title.textContent = `已成功订阅 ${subscription.planName}`;

    const subText = document.createElement('p');
    subText.className = 'modal-description centered';
    subText.textContent = `订单号：${subscription.orderId} · 有效期至 ${formatDate(subscription.expiresAt)}`;

    const keyBox = document.createElement('div');
    keyBox.className = 'modal-apikey-box';
    const keyLabel = document.createElement('span');
    keyLabel.textContent = '专属 API Key（请及时保存）';
    const keyCode = document.createElement('code');
    keyCode.textContent = subscription.apiKey;
    keyBox.append(keyLabel, keyCode);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'checkout-button';
    copyBtn.textContent = '复制 API Key';
    copyBtn.addEventListener('click', () => copyText(subscription.apiKey, copyBtn));

    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'back-button';
    doneBtn.textContent = '完成并查看调用示例';
    doneBtn.addEventListener('click', () => {
      modal.close();
      panelEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    modalBody.append(icon, title, subText, keyBox, copyBtn, doneBtn);
  }

  toggleBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentCycle = btn.dataset.cycle || 'monthly';
      toggleBtns.forEach((b) => b.classList.toggle('active', b === btn));
      renderPlans();
    });
  });

  toggleKeyBtn?.addEventListener('click', () => {
    keyVisible = !keyVisible;
    renderActiveSubscription();
  });

  copyKeyBtn?.addEventListener('click', () => {
    if (activeSubscription?.apiKey) {
      copyText(activeSubscription.apiKey, copyKeyBtn);
    }
  });

  resetSubBtn?.addEventListener('click', () => {
    saveSubscription(null);
    keyVisible = false;
    renderPlans();
    renderActiveSubscription();
  });

  modalClose?.addEventListener('click', () => modal.close());
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) modal.close();
  });

  renderPlans();
  renderActiveSubscription();
})();
