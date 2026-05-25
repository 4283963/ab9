const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const translationDict = {
  '宫保鸡丁': { en: 'Kung Pao Chicken', jp: '鶏肉のカシューナッツ和え' },
  '麻婆豆腐': { en: 'Mapo Tofu', jp: '麻婆豆腐' },
  '糖醋里脊': { en: 'Sweet and Sour Pork', jp: '酢豚' },
  '红烧肉': { en: 'Braised Pork Belly', jp: '豚の角煮' },
  '鱼香肉丝': { en: 'Fish-Flavored Pork', jp: '魚香肉絲' },
  '蛋炒饭': { en: 'Egg Fried Rice', jp: 'チャーハン' },
  '西红柿炒蛋': { en: 'Tomato Egg Stir-Fry', jp: 'トマトと卵の炒め物' },
  '青椒肉丝': { en: 'Green Pepper Steak', jp: 'チンジャオロース' },
  '水煮鱼': { en: 'Sichuan Boiled Fish', jp: '水煮魚' },
  '酸菜鱼': { en: 'Pickled Fish', jp: '酸菜魚' },
  '干煸豆角': { en: 'Dry-Fried Green Beans', jp: 'インゲンの炒め物' },
  '回锅肉': { en: 'Twice-Cooked Pork', jp: '回鍋肉' },
  '水煮牛肉': { en: 'Sichuan Boiled Beef', jp: '水煮牛肉' },
  '辣子鸡': { en: 'Spicy Chicken', jp: '鶏の唐辛子炒め' },
  '孜然羊肉': { en: 'Cumin Lamb', jp: '羊のクミン炒め' },
  '小笼包': { en: 'Soup Dumplings', jp: '小笼包' },
  '煎饺': { en: 'Pan-Fried Dumplings', jp: '餃子' },
  '春卷': { en: 'Spring Rolls', jp: '春巻き' },
  '八宝粥': { en: 'Eight-Treasure Porridge', jp: '八宝粥' },
  '皮蛋瘦肉粥': { en: 'Century Egg Pork Porridge', jp: 'ピータンと豚肉のお粥' }
};

function translate(zhName) {
  if (translationDict[zhName]) {
    return translationDict[zhName];
  }
  return {
    en: zhName + ' (EN)',
    jp: zhName + ' (JP)'
  };
}

function calculateLayout(dishes) {
  const MIN_FONT_SIZE = 14;
  const CARD_WIDTH = 300;
  const PRICE_PADDING = 20;

  function estimateTextWidth(text, lang, fontSize) {
    let charWidth;
    switch(lang) {
      case 'zh': charWidth = fontSize * 1.0; break;
      case 'en': charWidth = fontSize * 0.55; break;
      case 'jp': charWidth = fontSize * 0.9; break;
      default: charWidth = fontSize * 0.6;
    }
    return text.length * charWidth;
  }

  const priceWidth = Math.max(80, String(Math.max(...dishes.map(d => d.price))).length * 16 + 40);
  const availableWidth = CARD_WIDTH - priceWidth - PRICE_PADDING;

  let maxZhLen = 0, maxEnLen = 0, maxJpLen = 0;
  dishes.forEach(d => {
    maxZhLen = Math.max(maxZhLen, d.name_zh.length);
    maxEnLen = Math.max(maxEnLen, d.name_en.length);
    maxJpLen = Math.max(maxJpLen, d.name_jp.length);
  });

  let fontSize = 24;

  const checkOverflow = (fs) => {
    for (const d of dishes) {
      const zhWidth = estimateTextWidth(d.name_zh, 'zh', fs);
      const enWidth = estimateTextWidth(d.name_en, 'en', fs * 0.7);
      const jpWidth = estimateTextWidth(d.name_jp, 'jp', fs * 0.65);
      const maxTextWidth = Math.max(zhWidth, enWidth, jpWidth);
      if (maxTextWidth > availableWidth) {
        return true;
      }
    }
    return false;
  };

  while (fontSize > MIN_FONT_SIZE && checkOverflow(fontSize)) {
    fontSize -= 1;
  }

  if (maxZhLen <= 4 && fontSize > 24) fontSize = 24;
  else if (maxZhLen <= 8 && fontSize > 20) fontSize = 20;
  else if (maxZhLen <= 12 && fontSize > 18) fontSize = 18;
  else if (fontSize > 16) fontSize = 16;

  if (fontSize < MIN_FONT_SIZE) fontSize = MIN_FONT_SIZE;

  const lineHeight = Math.round(fontSize * 1.6);

  return {
    fontSize,
    lineHeight,
    priceWidth,
    cardPadding: Math.round(fontSize * 0.8),
    cardMargin: Math.round(fontSize * 0.5),
    layoutStyle: (maxZhLen > 10 || maxEnLen > 20) ? 'compact' : 'normal',
    minFontSize: MIN_FONT_SIZE
  };
}

class MenuStore {
  constructor() {
    this.dishes = [];
    this.layout = {
      fontSize: 20,
      lineHeight: 32,
      priceWidth: 100,
      cardPadding: 16,
      cardMargin: 10,
      layoutStyle: 'normal'
    };
  }

  addDish(dish) {
    const newDish = {
      id: uuidv4(),
      name_zh: dish.name_zh,
      price: dish.price,
      ...translate(dish.name_zh),
      createdAt: new Date().toISOString()
    };
    this.dishes.push(newDish);
    this.recalculateLayout();
    return newDish;
  }

  updateDish(id, updates) {
    const index = this.dishes.findIndex(d => d.id === id);
    if (index === -1) return null;
    
    if (updates.name_zh) {
      this.dishes[index].name_zh = updates.name_zh;
      const translations = translate(updates.name_zh);
      this.dishes[index].name_en = translations.en;
      this.dishes[index].name_jp = translations.jp;
    }
    if (updates.price !== undefined) {
      this.dishes[index].price = updates.price;
    }
    this.dishes[index].updatedAt = new Date().toISOString();
    this.recalculateLayout();
    return this.dishes[index];
  }

  deleteDish(id) {
    const index = this.dishes.findIndex(d => d.id === id);
    if (index === -1) return false;
    this.dishes.splice(index, 1);
    this.recalculateLayout();
    return true;
  }

  recalculateLayout() {
    if (this.dishes.length > 0) {
      this.layout = calculateLayout(this.dishes);
    }
  }

  getMenu() {
    return {
      dishes: this.dishes,
      layout: this.layout
    };
  }
}

const menuStore = new MenuStore();

const festivalThemes = {
  default: {
    id: 'default',
    name: '默认',
    emoji: '🏪',
    tablet: {
      background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      headerBg: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      cardBg: '#fafafa',
      cardBorder: '#e5e7eb',
      accentColor: '#667eea',
      textColor: '#1d1d1f'
    },
    printer: {
      restaurantName: '涉外餐厅',
      titleText: '=== 菜 单 MENU メニュー ==='
    }
  },
  mid_autumn: {
    id: 'mid_autumn',
    name: '中秋节',
    emoji: '🌕',
    tablet: {
      background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
      headerBg: 'linear-gradient(135deg, #2d1b4e 0%, #1a1a2e 100%)',
      cardBg: 'rgba(255, 255, 255, 0.05)',
      cardBorder: 'rgba(212, 175, 55, 0.3)',
      accentColor: '#d4af37',
      textColor: '#f5f5f5',
      decorativeElements: ['moon', 'stars', 'lanterns']
    },
    printer: {
      restaurantName: '🏮 赏月楼 🏮',
      titleText: '=== 中秋特供 Mid-Autumn Special ===',
      decoration: '🌕'
    }
  },
  spring_festival: {
    id: 'spring_festival',
    name: '春节',
    emoji: '🧧',
    tablet: {
      background: 'linear-gradient(135deg, #8b0000 0%, #c41e3a 50%, #dc143c 100%)',
      headerBg: 'linear-gradient(135deg, #a00000 0%, #8b0000 100%)',
      cardBg: 'rgba(255, 255, 255, 0.1)',
      cardBorder: 'rgba(255, 215, 0, 0.4)',
      accentColor: '#ffd700',
      textColor: '#fff',
      decorativeElements: ['lanterns', 'fireworks', 'fu']
    },
    printer: {
      restaurantName: '🏮 新春宴 🏮',
      titleText: '=== 新春菜品 Spring Festival Menu ===',
      decoration: '🧧'
    }
  },
  christmas: {
    id: 'christmas',
    name: '圣诞节',
    emoji: '🎄',
    tablet: {
      background: 'linear-gradient(135deg, #0d5c0d 0%, #1a4d1a 50%, #0a3d0a 100%)',
      headerBg: 'linear-gradient(135deg, #8b0000 0%, #0d5c0d 100%)',
      cardBg: 'rgba(255, 255, 255, 0.08)',
      cardBorder: 'rgba(255, 215, 0, 0.3)',
      accentColor: '#ff0000',
      textColor: '#fff',
      decorativeElements: ['snow', 'tree', 'stars']
    },
    printer: {
      restaurantName: '🎄 Christmas Feast 🎄',
      titleText: '=== Holiday Special Menu 节日特供 ===',
      decoration: '❄️'
    }
  },
  dragon_boat: {
    id: 'dragon_boat',
    name: '端午节',
    emoji: '🐉',
    tablet: {
      background: 'linear-gradient(135deg, #1a472a 0%, #2d5a3d 50%, #1e3a2f 100%)',
      headerBg: 'linear-gradient(135deg, #2d5a3d 0%, #1a472a 100%)',
      cardBg: 'rgba(255, 255, 255, 0.06)',
      cardBorder: 'rgba(255, 215, 0, 0.3)',
      accentColor: '#d4af37',
      textColor: '#f5f5f5',
      decorativeElements: ['waves', 'dragon', 'zongzi']
    },
    printer: {
      restaurantName: '🐉 龙舟阁 🐉',
      titleText: '=== 端午特供 Dragon Boat Special ===',
      decoration: '🌿'
    }
  }
};

let currentTheme = 'default';

function getAvailableThemes() {
  return Object.values(festivalThemes).map(({ id, name, emoji }) => ({ id, name, emoji }));
}

function getCurrentTheme() {
  return festivalThemes[currentTheme];
}

const clients = {
  tablet: null,
  printer: null,
  admin: null
};

function broadcastMenu() {
  const menuData = JSON.stringify({
    type: 'menu_update',
    data: {
      ...menuStore.getMenu(),
      theme: getCurrentTheme()
    }
  });

  wss.clients.forEach(client => {
    if (client.readyState === 1) {
      client.send(menuData);
    }
  });
}

function broadcastTheme() {
  const themeData = JSON.stringify({
    type: 'theme_update',
    data: getCurrentTheme()
  });

  wss.clients.forEach(client => {
    if (client.readyState === 1) {
      client.send(themeData);
    }
  });
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({
    type: 'menu_update',
    data: {
      ...menuStore.getMenu(),
      theme: getCurrentTheme()
    }
  }));

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      
      if (data.type === 'register') {
        if (data.role === 'tablet') clients.tablet = ws;
        else if (data.role === 'printer') clients.printer = ws;
        else if (data.role === 'admin') clients.admin = ws;
        ws.role = data.role;
        console.log(`Client registered: ${data.role}`);
      } else if (data.type === 'change_theme') {
        if (festivalThemes[data.themeId]) {
          currentTheme = data.themeId;
          broadcastTheme();
          ws.send(JSON.stringify({ type: 'theme_ack', success: true, theme: getCurrentTheme() }));
        } else {
          ws.send(JSON.stringify({ type: 'theme_ack', success: false, error: '主题不存在' }));
        }
      } else if (data.type === 'print_request') {
        if (clients.printer && clients.printer.readyState === 1) {
          clients.printer.send(JSON.stringify({
            type: 'print_job',
            data: data.data
          }));
          ws.send(JSON.stringify({ type: 'print_ack', success: true }));
        } else {
          ws.send(JSON.stringify({ type: 'print_ack', success: false, error: 'Printer not connected' }));
        }
      }
    } catch (e) {
      console.error('WebSocket message error:', e);
    }
  });

  ws.on('close', () => {
    if (ws.role === 'tablet') clients.tablet = null;
    else if (ws.role === 'printer') clients.printer = null;
    else if (ws.role === 'admin') clients.admin = null;
  });
});

app.get('/api/menu', (req, res) => {
  res.json(menuStore.getMenu());
});

app.post('/api/dishes', (req, res) => {
  const { name_zh, price } = req.body;
  if (!name_zh || !price) {
    return res.status(400).json({ error: '菜名和价格不能为空' });
  }
  const dish = menuStore.addDish({ name_zh, price: Number(price) });
  broadcastMenu();
  res.status(201).json(dish);
});

app.put('/api/dishes/:id', (req, res) => {
  const dish = menuStore.updateDish(req.params.id, req.body);
  if (!dish) {
    return res.status(404).json({ error: '菜品不存在' });
  }
  broadcastMenu();
  res.json(dish);
});

app.delete('/api/dishes/:id', (req, res) => {
  const success = menuStore.deleteDish(req.params.id);
  if (!success) {
    return res.status(404).json({ error: '菜品不存在' });
  }
  broadcastMenu();
  res.json({ success: true });
});

app.post('/api/translate', (req, res) => {
  const { text } = req.body;
  if (!text) {
    return res.status(400).json({ error: '需要翻译的文本不能为空' });
  }
  res.json(translate(text));
});

app.get('/api/themes', (req, res) => {
  res.json({
    available: getAvailableThemes(),
    current: getCurrentTheme()
  });
});

app.post('/api/themes/:themeId', (req, res) => {
  const themeId = req.params.themeId;
  if (!festivalThemes[themeId]) {
    return res.status(404).json({ error: '主题不存在' });
  }
  currentTheme = themeId;
  broadcastTheme();
  res.json({ success: true, theme: getCurrentTheme() });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🌐 涉外餐厅菜单管理系统`);
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`📊 管理后台: http://localhost:${PORT}/admin.html`);
  console.log(`📱 平板点餐: http://localhost:${PORT}/tablet.html`);
  console.log(`🖨️ 打印机:   http://localhost:${PORT}/printer.html`);
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`);
});

module.exports = { app, menuStore };
