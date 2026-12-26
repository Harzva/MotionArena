/**
 * MotionArena《AI 奇葩说》v2 Stickman Stage & Live Persuasion Analytics Module
 * Scope: Strictly upgrades `qipashuo_debate` mode only; zero side effects on other games.
 * Official Full Model Names: Qwen4-Max / 千问4 Max, DeepSeek-V4.1-Flash, GLM-5.4, DeepSeek-V4-Pro, Qwen4-35B.
 */
(function () {
  'use strict';

  if (typeof window === 'undefined' || typeof QPS_TOPICS === 'undefined' || typeof state === 'undefined') {
    return;
  }

  // 1. Register DeepSeek-V4-Pro & enforce strict official full model names
  if (Array.isArray(MODELS) && !MODELS.some((m) => m.id === 'deepseek-v4-pro')) {
    MODELS.splice(5, 0, {
      id: 'deepseek-v4-pro',
      name: 'DeepSeek-V4-Pro',
      short: 'DeepSeek-V4-Pro',
      officialZh: 'DeepSeek-V4-Pro',
      arch: 'whale',
      title: '深海逻辑宗师主辩',
      ultName: '深渊因果律破防重锤',
      color: '#2563eb',
      subColor: '#bfdbfe',
      cardBg: 'linear-gradient(155deg,rgba(37,99,235,0.28),rgba(12,16,26,0.96))',
      baseSkill: 0.94,
      baseLatency: 290,
      baseTokenMul: 0.94
    });
  }

  // Normalize qwen4-35b display name in MODELS so it uses strict official full name
  if (Array.isArray(MODELS)) {
    const m35 = MODELS.find((m) => m.id === 'qwen4-35b');
    if (m35) {
      m35.name = 'Qwen4-35B';
      m35.short = 'Qwen4-35B';
      m35.officialZh = 'Qwen4-35B';
    }
  }

  const STRICT_OFFICIAL_MODEL_NAMES = {
    'qwen4-max': 'Qwen4-Max · 千问4 Max',
    'qwen-max': 'Qwen4-Max · 千问4 Max',
    'deepseek-v4-1-flash': 'DeepSeek-V4.1-Flash',
    'colab-ds-7b': 'DeepSeek-V4.1-Flash',
    'glm-5-4': 'GLM-5.4',
    'or-glm-free': 'GLM-5.4',
    'deepseek-v4-pro': 'DeepSeek-V4-Pro',
    'deepseek-r1': 'DeepSeek-V4-Pro',
    'qwen4-35b': 'Qwen4-35B',
    'colab-qwen-7b': 'Qwen4-35B'
  };

  window.getQipashuoFullModelTitle = getQipashuoFullModelTitle = function (agentOrSlotIdx) {
    const ag = typeof agentOrSlotIdx === 'number' ? state.agents[agentOrSlotIdx] : agentOrSlotIdx;
    const m = ag ? getModel(ag.modelId) : MODELS[0];
    if (!m) return 'Qwen4-Max · 千问4 Max';
    return STRICT_OFFICIAL_MODEL_NAMES[m.id] || m.name.replace(/^\[[^\]]+\]\s*/g, '').replace(/:free$/i, '');
  };

  // Enable Inner Real OS contrast by default for Qipashuo v2
  state.qpsShowInnerOS = true;
  if (state.qpsSelectedSeatId === undefined) state.qpsSelectedSeatId = null;

  // 2. 10 Hall-of-Fame Blockbuster《奇葩说》Topics (#1 Default: Mind-Reading Capsule)
  const V2_BLOCKBUSTER_TOPICS = [
    {
      id: 'mind_reading_capsule',
      title: '如果有一颗「读心术胶囊」，吃了能听见伴侣、老板和朋友的所有心里话，你吃不吃？',
      shortTitle: '吃了能听见所有人心里话的「读心术胶囊」，你吃不吃？',
      redStance: '正方(红)：坚决吃！撕掉虚伪滤镜夺回人生知情权',
      blueStance: '反方(蓝)：打死不吃！留白与克制才是亲密关系的氧气',
      r1Red: {
        tactic: '数据实锤',
        text: '必须吃！成年人世界最大的沉没成本就是信息不对称：老板画饼背后是不是准备裁你？伴侣说没事到底是真没事还是冷战倒计时？吃下胶囊一秒清零猜忌内耗，把真心留给真正值得的人！',
        os: '直击职场画饼与感情猜忌两大痛点，理性数据派和实用派绝对秒亮红灯！'
      },
      r1Blue: {
        tactic: '共情故事',
        text: '千万别吃！人脑每天闪过上万个失控杂念，伴侣加班累极了心里闪过一秒厌烦，却依然忍住脾气给你煮了碗热面——爱不在那一秒未经修饰的恶念里，而在克制恶念后的行动里！',
        os: '祭出颜如晶封神逻辑“论迹不论心”，共情派和打工人的眼泪直接骗出来翻蓝灯！'
      },
      r2: [
        { side: 'RED', flaw: '幸存者偏差', text: '万一煮面里藏着算计背叛，你也装瞎到底？', os: '用背叛止损刺穿温情滤镜，抢攻实用派！', shatter: true },
        { side: 'BLUE', flaw: '偷换概念', text: '听见老板骂你蠢，明天房贷还不是得照样上班？', os: '打工人扎心暴击：听见真相更痛苦却辞不了职！', shatter: true },
        { side: 'RED', flaw: '宿命谬误', text: '早知老板想裁我，提前投简历骑驴找马不香？', os: '职场避险实操反杀，把打工人票仓抢回来！', shatter: true },
        { side: 'BLUE', flaw: '双标归谬', text: '你敢让你最爱的人也吃一颗听听你的杂念吗？', os: '灵魂反问将死正方！反骨派20席必起立翻蓝！', shatter: true },
        { side: 'RED', flaw: '滑坡恐吓', text: '题设胶囊只我吃，单向开图叫信息降维打击！', os: '紧扣单向收益题设，稳住理性派与实用派！', shatter: false },
        { side: 'BLUE', flaw: '孤岛悖论', text: '单向偷窥所有人底牌，你将永远失去信任的能力！', os: '点破上帝视角的永恒孤独，锁死心理防线！', shatter: false }
      ],
      r3Red: {
        tactic: '定义重构',
        text: '成年人要的不是塑料花式的虚假体面，而是看清人性幽暗后依然有底气做选择的清醒。吃下胶囊，做自己命运的明白人！',
        os: '把吃胶囊升华为清醒主权，最后10秒抢攻摇摆票！'
      },
      r3Blue: {
        tactic: '共情故事',
        text: '看破不说破，是人类进化出最温柔的铠甲。正是因为我们忍住了心里那句抱怨、说出了嘴上那句关心，人间才值得留恋！',
        os: '“忍住抱怨说出关心”终极共情绝杀，焊死全场泪点票仓！'
      }
    },
    {
      id: 'museum_fire_cat_or_art',
      title: '美术馆着火了，只能救一样，你救名画还是救猫？',
      shortTitle: '美术馆着火了，你救名画还是救猫？',
      redStance: '正方(红)：救名画！守护全人类不可再生的文明火种',
      blueStance: '反方(蓝)：救小猫！听见近处的哭声才是人性的锚点',
      r1Red: {
        tactic: '定义重构',
        text: '救名画！黄执中说得好，名画不是一块画布，而是人类文明千百年灵魂与审美的凝结。猫的生命固然宝贵，但名画一旦烧成灰烬，后世亿万人就永远失去了一座不可复刻的精神灯塔。',
        os: '先把文明火种与不可替代性立住，抢占理性派与实用派高地！'
      },
      r1Blue: {
        tactic: '归谬反讽',
        text: '救猫！李诞一句话戳破宏大叙事：远方的哭声固然崇高，但火场里那只猫正在你脚边惨叫！连眼前活生生颤抖的小生命都能狠心跨过去的人，你跟我谈名画里的人文关怀？',
        os: '用李诞近处哭声归谬暴击崇高伪善，反骨派和共情派直接炸场翻蓝！'
      },
      r2: [
        { side: 'RED', flaw: '情感绑架', text: '消防员冲火场抢救国宝文物，难道也是冷血伪善？', os: '搬出故宫敦煌护宝实例，反杀道德指控！', shatter: true },
        { side: 'BLUE', flaw: '偷换主体', text: '你是普通游客不是护宝员，猫就在你脚边凄厉惨叫！', os: '拉回普通人第一现场本能，打工人秒共鸣！', shatter: true },
        { side: 'RED', flaw: '感官偏见', text: '只因名画不会喵喵叫，千年文明就活该被烧毁？', os: '“名画不会叫”金句反击，理性派大波浪回流！', shatter: true },
        { side: 'BLUE', flaw: '价值虚无', text: '画烧了还有高清数字扫描，猫死了能Ctrl+Z复活？', os: '数字备份 vs 生命不可逆，硬核拆解唯一性！', shatter: true },
        { side: 'RED', flaw: '载体混淆', text: 'JPG截图能替代梵高真迹笔触？那看照片算旅游？', os: '归谬数字替代论，守住真迹神圣性！', shatter: false },
        { side: 'BLUE', flaw: '宏大空转', text: '抱走猫顺手把画往门外踹一脚，先保住一条活命！', os: '市井机智喜剧收尾，通吃反骨与共情席位！', shatter: false }
      ],
      r3Red: {
        tactic: '数据实锤',
        text: '人之所以超越动物本能，正因为我们愿意为世代传承的文明记忆冒险。救下那幅画，是替尚未出生的后代留住仰望星空的窗口！',
        os: '文明世代契约收官，锁定理性与高阶价值票！'
      },
      r3Blue: {
        tactic: '共情故事',
        text: '世界从来不缺为宏大口号献祭具体生命的人，缺的是听见一声微弱喵叫就肯弯下腰的普通人。救下那只猫，你的良心余生都不会着火！',
        os: '“良心余生不着火”压哨暴击，稳拿终局跑票王！'
      }
    },
    {
      id: 'friend_partner_cheating',
      title: '好朋友的伴侣出轨了，你要不要告诉 TA？',
      shortTitle: '好朋友的伴侣出轨了，你要不要告诉TA？',
      redStance: '正方(红)：必须告诉！真朋友绝不看着TA在谎言里裸奔',
      blueStance: '反方(蓝)：别直接捅！越界替人掀桌往往连朋友都没得做',
      r1Red: {
        tactic: '共情故事',
        text: '必须告诉！颜如晶说伴侣像衣服、朋友像大肠，哪有看着别人弄脏你的大肠还装哑巴的？全世界都知道TA被背叛只有TA蒙在鼓里，而你知情不报，这就是对挚友的二次背叛！',
        os: '甩出颜如晶封神大肠论，共情派和反骨派瞬间燃起来亮红灯！'
      },
      r1Blue: {
        tactic: '数据实锤',
        text: '别冲动直说！现实里八成伴侣吵完架三天就床头和好，到时候你在他们眼里就是看过全部丑态的尴尬外人！成年人婚姻利益盘根错节，你替TA掀了桌，你能替TA还共同房贷吗？',
        os: '用“床头和好你变小丑+共同房贷”人间清醒实锤，打工人和实用派立刻翻蓝！'
      },
      r2: [
        { side: 'RED', flaw: '犬儒主义', text: '怕自己尴尬就眼睁睁看挚友被骗婚骗孕转移财产？', os: '财产与健康底线暴击，击穿自保算计！', shatter: true },
        { side: 'BLUE', flaw: '上帝视角', text: '万一人家早知情装糊涂，你捅破就是逼TA下不来台！', os: '戳破看破不说破的婚姻潜规则，反转全场！', shatter: true },
        { side: 'RED', flaw: '剥夺选择', text: '我给证据原不原谅归TA选，瞒着就是剥夺知情权！', os: '区分“告知权”与“决定权”，逻辑无懈可击！', shatter: true },
        { side: 'BLUE', flaw: '手段粗糙', text: '匿名发证据敲打出轨方收敛，何必亲手扎朋友心？', os: '高段位实操替代方案，实用主义者狂喜！', shatter: false },
        { side: 'RED', flaw: '纵容作恶', text: '敲打渣男只会让他藏更深，下次无缝把房款转空！', os: '资产转移痛点追击，打工人与数据派回翻红灯！', shatter: true },
        { side: 'BLUE', flaw: '情绪过载', text: '没铁证前贸然开口，反被倒打一耙说你挑拨离间！', os: '补齐证据链风控维度，守住审慎票！', shatter: false }
      ],
      r3Red: {
        tactic: '归谬反讽',
        text: '如果连挚友掉进火坑都要先算计自己会不会被烫着，那不叫高情商，叫凉薄。宁可TA和好后疏远我，也绝不让TA在欺骗里赔掉半生！',
        os: '义气与底线拉满，最后10秒通杀共情与反骨席位！'
      },
      r3Blue: {
        tactic: '定义重构',
        text: '真正的善良不是举着真相的刀替别人做手术，而是守住边界、留好退路，等TA自己想转身离开的那天，背后永远有你兜底的拥抱！',
        os: '把不直捅重构为温柔留退路，稳住蓝色阵营！'
      }
    },
    {
      id: 'exquisite_poverty_wrong',
      title: '年纪轻轻「精致穷」，有错吗？',
      shortTitle: '精致穷有错吗？',
      redStance: '正方(红)：有错！被消费主义洗脑透支抗风险底牌',
      blueStance: '反方(蓝)：没错！在出租屋里体面活着是年轻人的自救',
      r1Red: {
        tactic: '定义重构',
        text: '有错！黄执中一针见血：精致穷不是真精致，是拿商家定义的符号当体面！月薪五千分期买轻奢包，银行卡余额撑不过一场急诊，你买来的不是自由，是面对老板不敢辞职的软肋！',
        os: '用“商家符号+不敢辞职的软肋”双重定义重构，数据派和打工人秒投红方！'
      },
      r1Blue: {
        tactic: '共情故事',
        text: '没错！刚毕业挤在隔断间加班到深夜，省下那杯三十块的咖啡和香薰蜡烛也买不起一线城市半平米客厅，但它能让我觉得自己还像个人在生活，而不是一台只会攒钱的生存机器！',
        os: '出租屋香薰自救瞬间击中年轻打工人与共情派软肋，大波浪翻蓝！'
      },
      r2: [
        { side: 'RED', flaw: '虚假二分', text: '不买名牌就变机器？干净整洁读书跑步花几个钱？', os: '拆掉“精致=烧钱”的消费陷阱，理性派点赞！', shatter: true },
        { side: 'BLUE', flaw: '爹味说教', text: '花自己赚的工资没欠网贷，凭啥审判年轻人的快乐？', os: '反爹味道德审判！反骨派集体起立亮蓝灯！', shatter: true },
        { side: 'RED', flaw: '风险盲区', text: '零储蓄一旦家人急诊或被裁员，谁替你的精致买单？', os: '急诊与裁员抗风险底线暴击，瞬间破防吸票！', shatter: true },
        { side: 'BLUE', flaw: '因果倒置', text: '月薪四千存下五百就能抗大病？穷是阶段不是原罪！', os: '点破低薪起步期的现实约束，稳住打工人！', shatter: false },
        { side: 'RED', flaw: '麻痹陷阱', text: '正因本金少才该投技能成长，买包只会焊死在底层！', os: '人力资本复利账反杀，实用派倒戈红方！', shatter: true },
        { side: 'BLUE', flaw: '苦行迷信', text: '穿得体面见客户谈下大单，本身就是职场自我投资！', os: '把得体包装转化为生产力，漂亮挡拆！', shatter: false }
      ],
      r3Red: {
        tactic: '数据实锤',
        text: '真正的精致从来不是橱窗里的标价签，而是账户里有随时对烂工作说“不”的底气存款。攒下选择权，才是最高级的体面！',
        os: '存款选择权自由底气收尾，精准锁死打工人与理性派！'
      },
      r3Blue: {
        tactic: '归谬反讽',
        text: '别把年轻人对美好生活的一点点向往扣上罪名。允许自己在最穷的二十岁买一束花照亮狭小的房间，人才有心气熬过漫长寒冬！',
        os: '二十岁一束花意象绝杀，感性票仓全力冲刺！'
      }
    },
    {
      id: 'high_pay_hate_vs_low_pay_love',
      title: '高薪不喜欢的工作 vs 低薪很喜欢的工作，你选哪个？',
      shortTitle: '高薪不喜欢 vs 低薪很喜欢，你选哪个？',
      redStance: '正方(红)：选高薪不喜欢！先赚够筹码才有资格谈热爱',
      blueStance: '反方(蓝)：选低薪很喜欢！每天八小时枯萎多少工资都赔不起',
      r1Red: {
        tactic: '归谬反讽',
        text: '选高薪！傅首尔金句扎心：低薪很喜欢的工作，干着干着看着空荡荡的钱包也就没那么喜欢了；高薪不喜欢的工作，每月发薪日看一眼到账短信，我突然又觉得它眉清目秀！',
        os: '发薪日眉清目秀喜剧暴击！打工人、实用派、反骨派全场爆笑翻红灯！'
      },
      r1Blue: {
        tactic: '定义重构',
        text: '选低薪很喜欢！詹青云告诉我们，人生最黄金的三十年每天醒来都在痛苦消耗，赚来的高薪全交了情绪医药费；而真正的热爱会让你下班还自愿钻研，迟早长出别人抄不走的护城河！',
        os: '情绪医药费+热爱长出复利护城河，抢回理性与共情票！'
      },
      r2: [
        { side: 'RED', flaw: '浪漫滤镜', text: '把爱好当饭吃被甲方逼着改十版，热爱三天变噩梦！', os: '商业化摧毁爱好真相暴击，反骨派秒破防！', shatter: true },
        { side: 'BLUE', flaw: '折旧陷阱', text: '讨厌的活混到35岁没心气没绝活，第一批被裁更惨！', os: '35岁职场折旧危机反杀，打工人心头一紧！', shatter: true },
        { side: 'RED', flaw: '本金缺失', text: '高薪干五年攒够百万本金，35岁全职搞热爱更从容！', os: '财务缓冲路线图，数据派与实用派狂按红键！', shatter: true },
        { side: 'BLUE', flaw: '延迟幻觉', text: '习惯了高薪消费枷锁的人，一辈子都不敢退下来追梦！', os: '点破由奢入俭难的金手铐效应，直击灵魂！', shatter: true },
        { side: 'RED', flaw: '家庭责任', text: '父母住院急用二十万时，你的热爱能刷医保卡吗？', os: '家庭抗风险终极拷问，稳锁现实票仓！', shatter: false },
        { side: 'BLUE', flaw: '静态眼光', text: '热爱驱动你卷成行业前1%，低薪起点终会逆袭高薪！', os: '用内驱力长期收益曲线收口，稳住阵脚！', shatter: false }
      ],
      r3Red: {
        tactic: '数据实锤',
        text: '成年人先筑牢生存底盘，再谈诗和远方。选高薪不是向金钱低头，而是用最高效的职场交换，换取下班后守护家人的稳稳底气！',
        os: '守护家人的底气落地收官，焊死打工人与实用派！'
      },
      r3Blue: {
        tactic: '共情故事',
        text: '生命不是一张等退休才兑现的定期存单。选一份让你眼睛发亮的事业，哪怕起步清贫，你活着的每一分钟都是滚烫的！',
        os: '眼睛发亮的每一分钟，唤醒全场理想主义最后改票！'
      }
    },
    {
      id: 'weak_colleague_rescue',
      title: '职场中同事能力弱，要不要力挽狂澜帮 TA 兜底？',
      shortTitle: '同事能力弱，要不要力挽狂澜？',
      redStance: '正方(红)：要力挽狂澜！救的是项目招牌与你自己的晋升投名状',
      blueStance: '反方(蓝)：绝不乱兜底！能者多劳只会养成巨婴累死老实人',
      r1Red: {
        tactic: '定义重构',
        text: '要力挽狂澜！你以为你在救猪队友？不，你在救你简历上的核心项目！沉船时头等舱和经济舱一起淹死，关键时刻站出来扛住危局并公开留痕汇报，这就是你跃迁主管的最佳投名状！',
        os: '把兜底重构为“抢主管晋升投名状+保简历招牌”，实用派瞬间翻红！'
      },
      r1Blue: {
        tactic: '归谬反讽',
        text: '千万别瞎兜底！颜如晶开餐厅血泪教训：大厨偷懒你去炒菜，明天全店都躺平看你一个人刷盘子！职场最毒的坑就是“能者多劳”，你无偿擦屁股只会帮老板掩盖管理失职、给自己焊死背锅侠工牌！',
        os: '颜如晶开餐厅神比喻+背锅侠工牌！打工人DNA彻底觉醒集体翻蓝！'
      },
      r2: [
        { side: 'RED', flaw: '意气用事', text: '项目黄了全组年终奖清零，你为赌气连真金白银都不要？', os: '年终奖连坐机制反问，止血回拉数据派！', shatter: true },
        { side: 'BLUE', flaw: '责任错位', text: '划清分工邮件抄送老板，锅在TA头上凭啥扣我奖金？', os: '邮件留痕边界管理教科书，打工人拍案叫绝！', shatter: true },
        { side: 'RED', flaw: '格局受限', text: '老板提拔的是能平事的将才，不是只会写免责信的文员！', os: '点破向上晋升底层逻辑，抢回实用主义票仓！', shatter: true },
        { side: 'BLUE', flaw: '棘轮剥削', text: '救火一次变日常本分，下次没救成反而全怪你失职！', os: '升米恩斗米仇职场版，逻辑破防大吸票！', shatter: true },
        { side: 'RED', flaw: '非黑即白', text: '公开接管核心模块划走TA绩效，有偿力挽狂澜不香？', os: '带绩效划转的硬核接管方案，攻守兼备！', shatter: false },
        { side: 'BLUE', flaw: '劣币驱逐', text: '弱者躺平照拿工资，只会逼走所有真正干活的骨干！', os: '劣币驱逐良币组织学定律锁票！', shatter: false }
      ],
      r3Red: {
        tactic: '数据实锤',
        text: '高手在烂局里破局拿权，庸才在烂局里躺平比烂。带着锋芒力挽狂澜，把每一次危机都变成全公司看见你不可替代的舞台！',
        os: '带着锋芒破局拿权，冲刺收割进取型票仓！'
      },
      r3Blue: {
        tactic: '共情故事',
        text: '善良必须长出牙齿，帮忙必须标清边界。放下拯救职场巨婴的幻觉，让每个人背起自己的KPI因果，老实人才有活路！',
        os: '让每个人背起自己的因果，终局稳锁打工人票仓！'
      }
    },
    {
      id: 'human_brain_1sec_share',
      title: '如果全人类大脑一秒实现知识共享，是人类的福气还是灾难？',
      shortTitle: '全人类大脑一秒共享，是人类的福气还是灾难？',
      redStance: '正方(红)：天大福气！抹平教育鸿沟让人类科研文明指数爆炸',
      blueStance: '反方(蓝)：灭顶灾难！高危武器教材全员秒懂且抹杀思维多样性',
      r1Red: {
        tactic: '数据实锤',
        text: '绝对是福气！偏远山区孩子一秒拥有顶尖院士的数理医学知识库，寒窗二十年的教育鸿沟瞬间归零；全球八十亿大脑跨学科零摩擦协同，攻克癌症与可控核聚变指日可待！',
        os: '教育平权+科研奇点硬核愿景，理性派和共情派双双亮红灯！'
      },
      r1Blue: {
        tactic: '归谬反讽',
        text: '这是灭顶灾难！全人类一秒共享的不只是微积分，还有合成致命病毒、电网零日漏洞和黑客攻击的全套配方！更可怕的是当八十亿人知识结构完全同质化，人类就退化成了单点崩溃的克隆蜂群！',
        os: '致命病毒配方全员秒懂+单点崩溃蜂群，反骨派与数据派倒吸凉气翻蓝！'
      },
      r2: [
        { side: 'RED', flaw: '偏执恐慌', text: '全员秒懂防诈与安全补丁，骗子和黑客反而当场失业！', os: '攻防对称消解信息差犯罪，漂亮反击！', shatter: true },
        { side: 'BLUE', flaw: '攻防失衡', text: '八十亿人懂防守，只要一个疯子造出病毒就能毁灭地球！', os: '非对称毁灭风险暴击！全场逻辑破防大翻蓝！', shatter: true },
        { side: 'RED', flaw: '混淆概念', text: '共享存量知识不等于抹杀独立思考，站在巨人肩上跳更高！', os: '区分“知识库”与“创造力”，拉回理性票！', shatter: true },
        { side: 'BLUE', flaw: '动力枯竭', text: '我苦研十年你一秒免费同步，以后谁还肯坐冷板凳科研？', os: '搭便车公地悲剧直击人性，实用派秒懂！', shatter: true },
        { side: 'RED', flaw: '狭隘激励', text: '开源社区全球免费共享代码，Linux与大模型反而爆发了！', os: '用开源飞轮实证反驳公地悲剧！', shatter: false },
        { side: 'BLUE', flaw: '认知过载', text: '无知有时是慈悲，孩童一秒灌满成人世界黑暗面会崩溃！', os: '童年心理承载极限，感性补刀！', shatter: false }
      ],
      r3Red: {
        tactic: '共情故事',
        text: '从来只有垄断知识的特权者害怕知识平权。当每一个生在泥泞里的孩子都能一秒仰望人类全部智慧星空，那就是文明最灿烂的黎明！',
        os: '打破知识垄断平民史诗，最后10秒强力冲票！'
      },
      r3Blue: {
        tactic: '定义重构',
        text: '人类的伟大不在于装满同一份标准答案，而在于各自笨拙探索、误入歧途又意外撞见新大陆的参差多态。保留求知的过程，才保住了人之为人的浪漫！',
        os: '参差多态乃幸福本源，哲学升华锁定终局！'
      }
    },
    {
      id: 'is_time_the_final_fairness',
      title: '时间是不是最后的公平？',
      shortTitle: '时间是最后的公平吗？',
      redStance: '正方(红)：是！无论王侯将相每天都只有不可贿赂的24小时',
      blueStance: '反方(蓝)：不是！富人花钱买走他人时间，连生命长度都早被标价',
      r1Red: {
        tactic: '共情故事',
        text: '时间是最后的公平！陈铭说过，家世财富起点千差万别，唯独日历和死神从不收受贿赂。首富买不来第25个小时，寒门少年熬过的每一个苦读深夜，时间都一分不差地折算成破局筹码还给了他！',
        os: '死神不收贿赂+苦读时间复利，稳扎稳打先拿共情与理性席位！'
      },
      r1Blue: {
        tactic: '数据实锤',
        text: '别喝毒鸡汤了！颜如晶拆穿真相：打工人花3小时挤地铁、花2小时买菜洗碗，富人雇司机保姆助理把琐事清零，一天拥有16小时纯自由时间，连不同阶层人均预期寿命都相差十几年！',
        os: '通勤3小时 vs 花钱买时间+预期寿命差距，打工人和数据派彻底破防翻蓝！'
      },
      r2: [
        { side: 'RED', flaw: '偷换维度', text: '雇人只买走家务劳动，谁能替富人睡觉替他生老病死？', os: '死咬生命本体体验不可代理，稳住阵线！', shatter: false },
        { side: 'BLUE', flaw: '形式公平', text: 'ICU一天三万块续命五年，没钱只能放弃，这叫时间公平？', os: 'ICU医疗续命终极暴击！全场哗然大波浪翻蓝！', shatter: true },
        { side: 'RED', flaw: '虚无宿命', text: '若连时间公平都不信，普通人除了躺平认命还剩什么盼头？', os: '信念锚点反击宿命虚无，拉回实用派！', shatter: true },
        { side: 'BLUE', flaw: '麻醉鸡汤', text: '正因看清时间被剥削，才要争八小时工作制和全民医保！', os: '从鸡汤麻痹升维到制度改良，反骨派与打工人狂赞！', shatter: true },
        { side: 'RED', flaw: '忽视心流', text: '豪宅里勾心斗角失眠一晚，比不上普通人陪家人欢笑一小时！', os: '主观生命体验密度反杀物质占有！', shatter: true },
        { side: 'BLUE', flaw: '苦难美化', text: '骑手闯红灯抢那三分钟超时扣款时，哪来的心流欢笑？', os: '算法困在系统里的三分钟，现实锐度拉满！', shatter: false }
      ],
      r3Red: {
        tactic: '定义重构',
        text: '金钱能买来名表，买不来刻度里的热爱与专注。在属于你的两万多天里全情投入去爱去创造，时间终会给你最公正的回响！',
        os: '两万多天的专注回响，收割温情与进取席位！'
      },
      r3Blue: {
        tactic: '归谬反讽',
        text: '承认时间并不公平，不是为了躺平抱怨，而是为了不再用“你只是不够努力”去羞辱每一个被生活压弯腰的普通人。看见不公，改变才真正开始！',
        os: '拒绝羞辱普通人，极具人文力量的结辩锁死胜势！'
      }
    },
    {
      id: 'overnight_fame_at_20',
      title: '20 岁有个一夜成名的机会，该不该要？',
      shortTitle: '20岁有个一夜成名的机会，该不该要？',
      redStance: '正方(红)：果断要！接住时代杠杆红利省去二十年冷板凳',
      blueStance: '反方(蓝)：千万别要！德不配位的暴得大名必遭流量反噬毁终生',
      r1Red: {
        tactic: '数据实锤',
        text: '果断要！20岁试错成本最低！普通人默默苦熬二十年未必能被看见一眼，一夜成名直接给你顶级资源、第一桶金和行业入场券，就算三年后热度退去，手里的本金也早让你赢在起跑线！',
        os: '第一桶金+低试错成本杠杆账，实用派、打工人、数据派直接心动投红！'
      },
      r1Blue: {
        tactic: '归谬反讽',
        text: '千万别要！20岁心智与实力都没长齐，突然被流量捧上神坛，全网拿放大镜扒你隐私，半年过气跌回地面后，你既回不去踏实搬砖的普通日子，又撑不起虚荣心，余生全在戒断落差里烂掉！',
        os: '伤仲永+流量戒断反噬，理性派与共情派立刻警醒翻蓝！'
      },
      r2: [
        { side: 'RED', flaw: '因噎废食', text: '怕中彩票挥霍变穷，送你五千万头奖你难道当场撕掉？', os: '中彩票归谬杀！反骨派笑疯集体倒戈红方！', shatter: true },
        { side: 'BLUE', flaw: '不当类比', text: '彩票能蒙面领，一夜成名是全网裸奔被私生饭堵家门！', os: '隐私献祭与网暴代价精准拆穿彩票类比！', shatter: true },
        { side: 'RED', flaw: '低估成长', text: '用成名赚的钱请顶级名师闭关深造，先上车后补票不香？', os: '先上车后补票实战路线，实用派狂点头！', shatter: true },
        { side: 'BLUE', flaw: '人性高估', text: '日入百万直播带货时，20岁的谁还坐得住冷板凳读书？', os: '人性快钱成瘾定律一剑封喉，引发破防！', shatter: true },
        { side: 'RED', flaw: '精英傲慢', text: '寒门子弟一辈子就这一趟改命快车，不坐才是真糊涂！', os: '阶层跨越稀缺窗口共情，打工人狠狠翻红！', shatter: false },
        { side: 'BLUE', flaw: '幸存幻觉', text: '你只看到顶流风光，翻车负债退网的网红你数过几个？', os: '网红高淘汰率冷醒全场！', shatter: false }
      ],
      r3Red: {
        tactic: '定义重构',
        text: '机会从不等人万事俱备才敲门。20岁勇敢接住聚光灯，哪怕摔一跤也才22岁，年轻最大的特权就是敢向命运要一张头等舱船票！',
        os: '20岁敢要头等舱船票，点燃全场热血冲刺锁票！'
      },
      r3Blue: {
        tactic: '共情故事',
        text: '所有命运馈赠的礼物，早已在暗中标好了筹码。在根系还没扎稳泥土的20岁，慢一点长成参天大树，才不怕人生下半场的任何狂风！',
        os: '扎根泥土不惧狂风，沉稳力量守住蓝方阵线！'
      }
    },
    {
      id: 'ai_90work_halfpay',
      title: '如果 AI 能替你干掉 90% 的工作，但工资减半，你按不按这个按钮？',
      shortTitle: 'AI干掉90%工作但工资减半，你按不按？',
      redStance: '正方(红)：坚决按！时薪暴涨5倍拿回90%人生主权',
      blueStance: '反方(蓝)：坚决不按！房贷不打五折拒交职场议价底牌',
      r1Red: {
        tactic: '数据实锤',
        text: '必须按！算笔时薪账：工作量砍掉90%，工资只减50%，你的真实单位时薪直接暴涨5倍！拿回每天7小时去搞副业、陪家人或深造，才是打工人摆脱内卷陷阱的最优解。',
        os: '先用5倍时薪公式砸晕理性数据派和实用派，把“降薪”偷换成“时薪暴涨”，首轮先撬走蓝票！'
      },
      r1Blue: {
        tactic: '共情故事',
        text: '千万别按！房贷、房租和医院账单不会因为你按了按钮就跟着打五折。更残酷的是，当你亲手证明自己90%的工作可被AI替代，下个季度老板就会请走半价的你，留下免费的AI！',
        os: '直接戳打工人房贷痛点+被裁恐惧！唤醒生存焦虑让打工人席位乖乖翻回蓝灯！'
      },
      r2: [
        { side: 'RED', flaw: '滑坡谬误', text: '你不按老板就不买AI？别人按了卷死你！', os: '抓他静态博弈盲区，反骨派最爱听这种真相！', shatter: false },
        { side: 'BLUE', flaw: '幸存者偏差', text: '人人搞副业谁买单？半薪连试错本金都没了！', os: '戳破副业幻想！直接触发逻辑破防吸走摇摆票！', shatter: true },
        { side: 'RED', flaw: '虚假二分', text: '守着90%杂活才最先被裁，剩10%核心才值钱！', os: '重构核心价值定义，反杀他的裁员恐吓！', shatter: true },
        { side: 'BLUE', flaw: '偷换概念', text: '老板留你干10%？只会给你塞满900%新KPI！', os: '用职场真实加活定律暴击，打工人绝对秒懂破防！', shatter: true },
        { side: 'RED', flaw: '归谬反证', text: '照你怕加活，当年发明电脑你是不是也拒用？', os: '生产力工具归谬杀，封死他的退路！', shatter: false },
        { side: 'BLUE', flaw: '成本转嫁', text: '用电脑没降我半薪！凭啥AI红利全归老板？', os: '把矛盾精准引向分配正义，稳住基本盘！', shatter: false }
      ],
      r3Red: {
        tactic: '定义重构',
        text: '工业革命从不问马车夫愿不愿意。按下按钮不是向降薪低头，而是用一半的旧薪水，赎回你被无效日报和PPT绑架的整个人生下半场！',
        os: '最后10秒把格局拉到人生赎回权，通吃共情派和实用主义者，冲刺锁票！'
      },
      r3Blue: {
        tactic: '归谬反讽',
        text: '技术进步的意义是让普通人活得更有尊严，而不是逼我们在“累死”和“穷死”之间二选一。不按这个半价按钮，才是守住人类劳动定价权的底线！',
        os: '用劳动尊严与定价权收尾，把全部犹豫摇摆票死死焊在蓝方阵营！'
      }
    }
  ];

  // Replace QPS_TOPICS in-place so #1 default is Mind-Reading Capsule
  QPS_TOPICS.splice(0, QPS_TOPICS.length, ...V2_BLOCKBUSTER_TOPICS);
  state.qpsTopicIdx = 0;
  if (typeof GAME_THUMB_CACHE !== 'undefined' && GAME_THUMB_CACHE.clear) {
    GAME_THUMB_CACHE.clear();
  }

  // Custom Debate Topic Generator
  function buildCustomDebateTopic(rawInput) {
    const clean = String(rawInput || '').trim().replace(/\s+/g, ' ');
    const title = clean.endsWith('？') || clean.endsWith('?') ? clean : `${clean}？`;
    const core = clean.replace(/[？?！!。]+$/g, '');
    const shortTitle = title.length > 26 ? `${title.slice(0, 25)}…` : title;
    return {
      id: `custom_${Date.now()}`,
      isCustom: true,
      title,
      shortTitle,
      redStance: `正方(红)：坚决支持「${core.slice(0, 14)}」· 夺回主动破局进化`,
      blueStance: `反方(蓝)：坚决反对「${core.slice(0, 14)}」· 守住边界与人性底线`,
      r1Red: {
        tactic: '数据实锤',
        text: `针对「${core}」，正方坚定支持！算清真实成本收益账：与其在旧规则的模糊内耗里慢性失血，不如主动拥抱透明决策，把选择权与增量红利牢牢握在自己手里！`,
        os: `围绕自定义辩题「${shortTitle}」先立效率与选择权账本，精准收割数据派与实用派！`
      },
      r1Blue: {
        tactic: '共情故事',
        text: `反方坚决反对！在歌颂「${core}」的表面收益前，请先问问代价由谁买单？一旦这道口子被撕开，普通人最后的隐私缓冲、情感信任与退路往往最先沦为牺牲品！`,
        os: `直击自定义辩题背后的隐性代价与普通人软肋，立刻唤醒共情派与打工人翻蓝灯！`
      },
      r2: [
        { side: 'RED', flaw: '滑坡恐吓', text: '拿极端个案吓唬全场，难道怕噎着就永远戒掉吃饭？', os: '一针见血拆穿反方滑坡恐吓，反骨派秒翻红灯！', shatter: true },
        { side: 'BLUE', flaw: '幸存者偏差', text: '赢家通吃红利，试错的苦果却逼普通人兜底买单？', os: '分配不公灵魂追问，触发逻辑破防吸走摇摆票！', shatter: true },
        { side: 'RED', flaw: '静态盲区', text: '躺平拒变才最先出局，白纸黑字锁住契约边界即可！', os: '用契约边界反杀失控论，拉回实用主义席位！', shatter: true },
        { side: 'BLUE', flaw: '偷换概念', text: '解释权全在强者手里，底线退让一寸就会失守一丈！', os: '棘轮效应贴脸暴击，打工人集体破防翻蓝！', shatter: true },
        { side: 'RED', flaw: '双重标准', text: '每次新事物出现你都喊狼来了，最后哪次不是真香？', os: '历史归谬反讽拉满开杠火药味！', shatter: false },
        { side: 'BLUE', flaw: '工具异化', text: '人是目的不是筹码，别拿冰冷效率碾压真实感受！', os: '人本主义底线收口，稳住蓝方终盘！', shatter: false }
      ],
      r3Red: {
        tactic: '定义重构',
        text: `面对「${core}」，真正的成熟不是闭上眼假装风浪不存在，而是在看清代价后依然握紧方向盘，替自己争一个更自由的答案！`,
        os: '升华个体选择主权，最后10秒冲刺锁票！'
      },
      r3Blue: {
        tactic: '归谬反讽',
        text: `并不是每一种激进都叫勇敢。在「${core}」面前守住那条不退让的底线，才是我们对人间温情与普通人尊严最清醒的守护！`,
        os: '用清醒护城河对冲激进叙事，焊死蓝方终局票仓！'
      }
    };
  }

  function applyCustomQipashuoTopic(customText) {
    const clean = String(customText || '').trim();
    if (!clean) {
      if (typeof showToast === 'function') showToast('✍️ 请先输入自定义辩题内容再点击「开辩」！');
      return { ok: false, reason: 'empty_topic' };
    }
    const customObj = buildCustomDebateTopic(clean);
    const existingCustomIdx = QPS_TOPICS.findIndex((t) => t.isCustom);
    if (existingCustomIdx >= 0) {
      QPS_TOPICS[existingCustomIdx] = customObj;
      state.qpsTopicIdx = existingCustomIdx;
    } else {
      QPS_TOPICS.push(customObj);
      state.qpsTopicIdx = QPS_TOPICS.length - 1;
    }
    state.qpsLastCustomInput = clean;
    const gi = NATIVE_GAMES.findIndex((x) => x.cfg && x.cfg.mode === 'qipashuo_debate');
    if (gi >= 0 && state.gameIdx !== gi) state.gameIdx = gi;
    stopLoop();
    resetMatch(false);
    renderBespokeBottomHud();
    startLoop();
    if (typeof showToast === 'function') showToast(`🔥 自定义辩题已开辩：${customObj.shortTitle}`);
    return { ok: true, topicIdx: state.qpsTopicIdx, topic: customObj };
  }

  // 3. 4-Round Vote Swing History & Per-Seat Audience Attribution Tracking
  const PERSONA_REASON_TEMPLATES = {
    rational: {
      RED: '正方的定量推演与成本收益账算得极其清晰，有效证伪了对面的恐慌假设，我果断改按红键。',
      BLUE: '反方精准抓住了幸存者偏差与长期棘轮风险，从期望值风控出发我选择倒戈蓝方。'
    },
    empathy: {
      RED: '正方直面真实处境的坦诚深深打动了我，不愿再看身边人困在虚伪内耗里，改亮红灯。',
      BLUE: '反方那句“克制恶念后的温柔行动才是爱”瞬间戳中泪点，人间需要留白，我翻蓝灯。'
    },
    worker: {
      RED: '作为一线打工人，正方给出的避险破局与拿回主动权方案太接地气了，这票必须投红方！',
      BLUE: '房贷不打折和职场加活定律简直在演我的日常！反方太懂打工人生存痛点了，连夜翻蓝！'
    },
    pragmatic: {
      RED: '正方给出了清晰的契约边界与可执行的止损路径，实用主义权衡之下红方更具可行性。',
      BLUE: '反方指出的执行失控成本与缺乏退出机制非常致命，稳妥起见我把票锁在蓝方。'
    },
    rebel: {
      RED: '正方刚才那记贴脸归谬直接把反方干沉默了，拆穿双标太解气，反骨派爽快翻红灯！',
      BLUE: '反方灵魂反问当场抓包正方逻辑漏洞，杠精表示这波破防心服口服，反手改投蓝方！'
    }
  };

  function syncRoundHistorySnapshot(w, stageKey, label, note) {
    if (!w || w.mode !== 'qipashuo_debate') return;
    if (!Array.isArray(w.voteHistory)) w.voteHistory = [];
    const entry = {
      key: stageKey,
      label,
      roundCode: w.roundCode || stageKey,
      tick: state.tick || 0,
      red: w.redVotes,
      blue: w.blueVotes,
      redSwing: w.redSwing,
      blueSwing: w.blueSwing,
      note: note || w.phaseText || ''
    };
    const idx = w.voteHistory.findIndex((x) => x.key === stageKey);
    if (idx >= 0) w.voteHistory[idx] = entry;
    else w.voteHistory.push(entry);
  }

  const _origInitQipashuoDebate = initQipashuoDebate;
  window.initQipashuoDebate = initQipashuoDebate = function (cfg) {
    _origInitQipashuoDebate(cfg);
    const w = state.world;
    if (!w || w.mode !== 'qipashuo_debate') return;
    state.qpsSelectedSeatId = null;
    w.audience.forEach((seat) => {
      seat.initialSide = seat.side;
      seat.flipCount = 0;
      seat.lastFlipRound = 'R0';
      seat.lastTriggerSpeaker = '赛前摸底直觉';
      seat.lastTriggerTactic = '初始立场';
      seat.reason = `赛前摸底基于【${seat.personaName}】生活经验先站${seat.side === 'RED' ? '红方(正方)' : '蓝方(反方)'}，等待正反方一辩立论与开杠交锋。`;
    });
    w.voteHistory = [];
    syncRoundHistorySnapshot(w, 'R0', 'R0 摸底', `赛前摸底 ${w.initialRed}:${w.initialBlue}`);
    w.stickmanAnim = {
      mode: 'IDLE',
      slamUntil: 0,
      lastSpeechMs: performance.now()
    };
  };

  const _origTriggerQpsVoteSwing = triggerQpsVoteSwing;
  window.triggerQpsVoteSwing = triggerQpsVoteSwing = function (w, toSide, count, targetPersonas, opts = {}) {
    const beforeSides = w && Array.isArray(w.audience) ? w.audience.map((s) => s.side) : [];
    const swung = _origTriggerQpsVoteSwing(w, toSide, count, targetPersonas, opts);
    if (w && w.mode === 'qipashuo_debate' && swung > 0) {
      const spkSeat = w.activeSpeakerSeat ?? (toSide === 'RED' ? w.redSeats[0] : w.blueSeats[0]);
      const spkTitle = getQipashuoFullModelTitle(state.agents[spkSeat]);
      const rCode = w.roundCode || (w.round === 2 ? 'R2' : (w.round === 1 ? 'R1' : 'R3'));
      w.audience.forEach((seat, idx) => {
        if (beforeSides[idx] !== seat.side) {
          seat.flipCount = (seat.flipCount || 0) + 1;
          seat.lastFlipRound = rCode;
          seat.lastTriggerSpeaker = spkTitle;
          seat.lastTriggerTactic = opts.shatter ? '⚡逻辑破防' : (rCode === 'R2' ? '⚡贴脸开杠' : '立论说服');
          const tpl = (PERSONA_REASON_TEMPLATES[seat.persona] || PERSONA_REASON_TEMPLATES.worker)[toSide];
          seat.reason = `[${rCode} 被 ${spkTitle} 说服翻${toSide === 'RED' ? '红' : '蓝'}灯] ${tpl}`;
        }
      });
      const stageKey = w.round === 1 ? 'R1' : (w.round === 2 ? 'R2' : (w.round >= 3 ? 'R3' : 'R0'));
      const stageLabels = { R0: 'R0 摸底', R1: 'R1 立论', R2: 'R2 开杠', R3: 'R3 终局' };
      syncRoundHistorySnapshot(w, stageKey, stageLabels[stageKey] || stageKey, `${stageKey} ${w.redVotes}:${w.blueVotes}`);
    }
    return swung;
  };

  const _origExecuteQipashuoCustomSpeech = executeQipashuoCustomSpeech;
  window.executeQipashuoCustomSpeech = executeQipashuoCustomSpeech = function (side, tacticName, textStr, opts = {}) {
    const res = _origExecuteQipashuoCustomSpeech(side, tacticName, textStr, opts);
    const w = state.world;
    if (w && w.mode === 'qipashuo_debate') {
      w.stickmanAnim = w.stickmanAnim || {};
      w.stickmanAnim.lastSpeechMs = performance.now();
      w.stickmanAnim.slamUntil = performance.now() + 900;
      w.stickmanAnim.mode = (opts.isKaigang || w.round === 2) ? 'KAIGANG' : 'SPEAKING';
      const latestBubble = res.side === 'RED' ? w.redBubble : w.blueBubble;
      if (latestBubble && res.swung > 0) {
        const snippet = latestBubble.text.slice(0, 22);
        w.audience.forEach((s) => {
          if (s.side === res.side && s.lastFlipRound === (w.roundCode || 'R1') && !s.reason.includes('“')) {
            s.reason = `${s.reason}（触动金句：“${snippet}…”）`;
          }
        });
      }
      renderQpsV2AnalyticsPanel();
    }
    return res;
  };

  const _origStepQipashuoDebate = stepQipashuoDebate;
  window.stepQipashuoDebate = stepQipashuoDebate = function (headless = false) {
    const out = _origStepQipashuoDebate(headless);
    const w = state.world;
    if (w && w.mode === 'qipashuo_debate') {
      if (w.round === 1) syncRoundHistorySnapshot(w, 'R1', 'R1 立论', `R1立论 ${w.redVotes}:${w.blueVotes}`);
      else if (w.round === 2) syncRoundHistorySnapshot(w, 'R2', 'R2 开杠', `R2开杠 ${w.redVotes}:${w.blueVotes}`);
      else if (w.round >= 3) syncRoundHistorySnapshot(w, 'R3', 'R3 终局', `终局锁票 ${w.redVotes}:${w.blueVotes}`);
      w.stickmanAnim = w.stickmanAnim || {};
      w.stickmanAnim.mode = w.round === 2 ? 'KAIGANG' : (w.round >= 4 ? 'VICTORY' : 'SPEAKING');
      w.stickmanAnim.slamUntil = performance.now() + 850;
      if (!headless) renderQpsV2AnalyticsPanel();
    }
    return out;
  };

  // 4. Anthropomorphic Animated Red & Blue Stickman Debaters + Purple Comic Cloud OS + 100-Seat Mini Stickman Stage
  function drawPurpleComicCloud(c, cx, cy, w, h, targetHeadX, targetHeadY, compact) {
    c.save();
    const rx = cx - w / 2;
    const ry = cy - h / 2;

    // Fluffy purple comic cloud silhouette bumps around perimeter
    const bumpR = compact ? 4.2 : 6.2;
    const fillGrad = c.createLinearGradient(rx, ry, rx, ry + h);
    fillGrad.addColorStop(0, 'rgba(88, 28, 135, 0.96)');
    fillGrad.addColorStop(1, 'rgba(49, 16, 104, 0.97)');

    const bumpCenters = [
      [rx + w * 0.12, ry + 1.5],
      [rx + w * 0.34, ry + 0.5],
      [rx + w * 0.58, ry + 0.5],
      [rx + w * 0.84, ry + 1.5],
      [rx + w - 2, cy],
      [rx + 2, cy],
      [rx + w * 0.22, ry + h - 1],
      [rx + w * 0.76, ry + h - 1]
    ];
    bumpCenters.forEach(([bx, by]) => {
      c.beginPath();
      c.arc(bx, by, bumpR, 0, Math.PI * 2);
      c.fillStyle = fillGrad;
      c.fill();
      c.strokeStyle = '#d8b4fe';
      c.lineWidth = 1.25;
      c.stroke();
    });

    drawRoundRectPath(c, rx, ry, w, h, compact ? 9 : 13);
    c.fillStyle = fillGrad;
    c.fill();
    c.strokeStyle = '#c084fc';
    c.lineWidth = 1.55;
    c.stroke();

    // Comic thought-cloud tail bubbles leading straight toward speaking stickman's head
    const tX = typeof targetHeadX === 'number' ? targetHeadX : cx;
    const tY = typeof targetHeadY === 'number' ? targetHeadY : (ry + h + 14);
    const startX = Math.max(rx + 14, Math.min(rx + w - 14, tX * 0.7 + cx * 0.3));
    const startY = ry + h + 2.5;
    const midDotX = startX + (tX - startX) * 0.52;
    const midDotY = startY + Math.min(compact ? 5 : 8, Math.max(3, (tY - startY) * 0.48));

    [[startX, startY, compact ? 2.5 : 3.6], [midDotX, midDotY, compact ? 1.7 : 2.3]].forEach(([px, py, pr]) => {
      c.beginPath();
      c.arc(px, py, pr, 0, Math.PI * 2);
      c.fillStyle = 'rgba(107, 33, 168, 0.96)';
      c.fill();
      c.strokeStyle = '#e9d5ff';
      c.lineWidth = 1.1;
      c.stroke();
    });
    c.restore();
  }

  function drawAnimatedStickmanDebater(c, opts) {
    const {
      x, y, scale, side, isPrimary, isSpeaking, isKaigang, showOS, now, compact
    } = opts;
    const isRed = side === 'RED';
    const dir = isRed ? 1 : -1; // Red faces right (+1), Blue faces left (-1)
    const phase = now * 0.011 + (isPrimary ? 0 : 1.7);
    const mainCol = isRed ? '#fb7185' : '#60a5fa';

    // Anthropomorphic State Machine Kinematics
    let leanX = 0;
    let bounceY = Math.sin(phase * 0.65) * 1.1;
    let headTurnX = 0;
    if (isKaigang) {
      // Aggressive forward lean nose-to-nose!
      leanX = dir * (compact ? 8 : 14) + Math.sin(now * 0.03) * dir * 2.4;
      bounceY = -Math.abs(Math.sin(now * 0.025)) * 2.5;
    } else if (isSpeaking) {
      // Active opening/closing speech forward lean & rhythm bounce
      leanX = dir * (compact ? 3.5 : 6.5) + Math.sin(phase * 1.35) * dir * 1.8;
      bounceY = -Math.abs(Math.sin(phase * 1.45)) * 2.3;
    }
    if (showOS && isSpeaking) {
      // Sideways furtive glance with cold sweat drop 💦
      headTurnX = -dir * 3.0;
    }

    const hipX = x + leanX * 0.32;
    const hipY = y + 3 * scale;
    const shoulderX = x + leanX;
    const shoulderY = y - 16.5 * scale + bounceY;
    const headX = shoulderX + headTurnX * scale * 0.42;
    const headY = shoulderY - 11.2 * scale;
    const headR = 7.6 * scale;

    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';

    // Spotlight aura behind active stickman
    if (isSpeaking || isKaigang) {
      const hg = c.createRadialGradient(headX, shoulderY, 2, headX, shoulderY, 27 * scale);
      hg.addColorStop(0, isRed ? 'rgba(244,63,94,0.34)' : 'rgba(59,130,246,0.34)');
      hg.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = hg;
      c.beginPath();
      c.arc(headX, shoulderY, 27 * scale, 0, Math.PI * 2);
      c.fill();
    }

    // Stickman Legs planted behind podium
    c.strokeStyle = '#e4e4e7';
    c.lineWidth = Math.max(1.8, 2.5 * scale);
    c.beginPath();
    c.moveTo(hipX, hipY);
    c.lineTo(hipX - 5 * scale, hipY + 11 * scale);
    c.moveTo(hipX, hipY);
    c.lineTo(hipX + 5 * scale, hipY + 11 * scale);
    c.stroke();

    // Torso / Spine
    c.strokeStyle = '#ffffff';
    c.lineWidth = Math.max(2.1, 3.0 * scale);
    c.beginPath();
    c.moveTo(hipX, hipY);
    c.lineTo(shoulderX, shoulderY);
    c.stroke();

    // Camp Signature Accessory #1: Red Tie (红方红领带) vs Blue Scarf (蓝方蓝围巾)
    if (isRed) {
      const tieSwing = (isSpeaking || isKaigang) ? Math.sin(phase * 2.0) * 2.6 * scale : 0;
      c.fillStyle = '#e11d48';
      c.strokeStyle = '#fda4af';
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(shoulderX, shoulderY + 1.4 * scale);
      c.lineTo(shoulderX + 2.8 * scale + tieSwing, shoulderY + 10.8 * scale);
      c.lineTo(shoulderX + tieSwing * 1.15, shoulderY + 14.4 * scale);
      c.lineTo(shoulderX - 2.4 * scale + tieSwing, shoulderY + 10.8 * scale);
      c.closePath();
      c.fill();
      c.stroke();
    } else {
      const scarfWave = Math.sin(phase * 1.8) * 2.8 * scale;
      c.strokeStyle = '#3b82f6';
      c.lineWidth = Math.max(2.5, 3.6 * scale);
      c.beginPath();
      c.moveTo(shoulderX - 4.8 * scale, shoulderY + 1.2 * scale);
      c.lineTo(shoulderX + 4.8 * scale, shoulderY + 1.6 * scale);
      c.stroke();
      c.strokeStyle = '#60a5fa';
      c.lineWidth = Math.max(1.9, 2.6 * scale);
      c.beginPath();
      c.moveTo(shoulderX - dir * 2.8 * scale, shoulderY + 2 * scale);
      c.quadraticCurveTo(
        shoulderX - dir * 9.5 * scale,
        shoulderY + 6 * scale + scarfWave,
        shoulderX - dir * 13 * scale,
        shoulderY + 11.5 * scale + scarfWave
      );
      c.stroke();
    }

    // Stickman Arms State Machine
    c.strokeStyle = '#f8fafc';
    c.lineWidth = Math.max(1.9, 2.5 * scale);
    if (isKaigang) {
      // R2 Face-to-Face Nose-Pointing Mutual Rebuttal!
      const jab = Math.sin(now * 0.036) * 3.0 * scale;
      const frontHandX = shoulderX + dir * (20.5 * scale + jab);
      const frontHandY = headY + 1.2 * scale;
      c.beginPath();
      c.moveTo(shoulderX, shoulderY + 1.8 * scale);
      c.lineTo(shoulderX + dir * 11 * scale, shoulderY - 2.2 * scale);
      c.lineTo(frontHandX, frontHandY);
      c.stroke();

      // Extended pointing index finger aimed right at opponent's nose
      c.strokeStyle = mainCol;
      c.lineWidth = Math.max(1.8, 2.3 * scale);
      c.beginPath();
      c.moveTo(frontHandX, frontHandY);
      c.lineTo(frontHandX + dir * 4.8 * scale, frontHandY - 0.5 * scale);
      c.stroke();

      // Other hand gripping/slamming lectern edge
      c.strokeStyle = '#e4e4e7';
      c.beginPath();
      c.moveTo(shoulderX, shoulderY + 2 * scale);
      c.lineTo(shoulderX - dir * 6.5 * scale, shoulderY + 8 * scale);
      c.lineTo(shoulderX + dir * 4.5 * scale, hipY + 0.5 * scale);
      c.stroke();
    } else if (isSpeaking) {
      // Rhythmic waving + podium slamming
      const waveAng = Math.sin(phase * 2.2);
      const slamPhase = Math.cos(phase * 2.2);
      const waveHandX = shoulderX + dir * (13.5 + waveAng * 4) * scale;
      const waveHandY = shoulderY - (6.5 + Math.abs(waveAng) * 5.5) * scale;
      c.beginPath();
      c.moveTo(shoulderX, shoulderY + 1.5 * scale);
      c.lineTo(shoulderX + dir * 7.5 * scale, shoulderY - 1.5 * scale);
      c.lineTo(waveHandX, waveHandY);
      c.stroke();

      // Podium-slamming hand + impact shock ring
      const slamY = hipY + (slamPhase > 0.5 ? 2.2 : -2.6) * scale;
      c.beginPath();
      c.moveTo(shoulderX, shoulderY + 2 * scale);
      c.lineTo(shoulderX - dir * 5 * scale, shoulderY + 7.5 * scale);
      c.lineTo(shoulderX + dir * 6.5 * scale, slamY);
      c.stroke();
      if (slamPhase > 0.6) {
        c.strokeStyle = '#fde047';
        c.lineWidth = 1.25;
        c.beginPath();
        c.arc(shoulderX + dir * 6.5 * scale, hipY + 2 * scale, 4.8 * scale, Math.PI, 0);
        c.stroke();
      }
    } else {
      // Calm listening / arms folded behind lectern
      c.beginPath();
      c.moveTo(shoulderX, shoulderY + 2 * scale);
      c.lineTo(shoulderX - dir * 6 * scale, shoulderY + 9 * scale);
      c.lineTo(shoulderX + dir * 3 * scale, shoulderY + 10 * scale);
      c.moveTo(shoulderX, shoulderY + 2 * scale);
      c.lineTo(shoulderX + dir * 6 * scale, shoulderY + 9 * scale);
      c.stroke();
    }

    // Stickman Head
    c.fillStyle = '#0f172a';
    c.strokeStyle = (isSpeaking || isKaigang) ? '#fde047' : '#f8fafc';
    c.lineWidth = Math.max(1.9, 2.5 * scale);
    c.beginPath();
    c.arc(headX, headY, headR, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    // Camp Signature Accessory #2: Red Headband (红发带) vs Blue Glasses (蓝眼镜)
    if (isRed) {
      c.strokeStyle = '#f43f5e';
      c.lineWidth = Math.max(2.1, 2.9 * scale);
      c.beginPath();
      c.moveTo(headX - headR * 0.96, headY - headR * 0.40);
      c.lineTo(headX + headR * 0.96, headY - headR * 0.40);
      c.stroke();
      const tailLift = Math.sin(phase * 2.2) * 2.6 * scale;
      c.lineWidth = Math.max(1.4, 1.9 * scale);
      c.beginPath();
      c.moveTo(headX - dir * headR * 0.94, headY - headR * 0.40);
      c.lineTo(headX - dir * (headR + 6.5 * scale), headY - headR * 0.65 + tailLift);
      c.moveTo(headX - dir * headR * 0.94, headY - headR * 0.32);
      c.lineTo(headX - dir * (headR + 5.2 * scale), headY + tailLift * 0.7);
      c.stroke();
    } else {
      c.strokeStyle = '#60a5fa';
      c.lineWidth = Math.max(1.25, 1.65 * scale);
      const gx1 = headX - 2.7 * scale + dir * 1.0 * scale;
      const gx2 = headX + 2.7 * scale + dir * 1.0 * scale;
      const gy = headY - 0.6 * scale;
      c.beginPath();
      c.arc(gx1, gy, 2.3 * scale, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.arc(gx2, gy, 2.3 * scale, 0, Math.PI * 2);
      c.stroke();
      c.beginPath();
      c.moveTo(gx1 + 2.1 * scale, gy);
      c.lineTo(gx2 - 2.1 * scale, gy);
      c.stroke();
    }

    // Eyes + Expressive Eyebrows (挑眉) + Animated Mouth
    const eyeOffX = dir * 1.3 * scale + (showOS && isSpeaking ? -dir * 2.3 * scale : 0);
    const eyeY = headY - 0.6 * scale;
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(headX - 2.3 * scale + eyeOffX, eyeY, 1.15 * scale, 0, Math.PI * 2);
    c.arc(headX + 2.3 * scale + eyeOffX, eyeY, 1.15 * scale, 0, Math.PI * 2);
    c.fill();

    const browLift = (isSpeaking || isKaigang) ? (0.8 + Math.abs(Math.sin(phase * 2.0)) * 1.6) * scale : 0;
    c.strokeStyle = isRed ? '#fda4af' : '#93c5fd';
    c.lineWidth = Math.max(1.15, 1.45 * scale);
    c.beginPath();
    if (isKaigang) {
      c.moveTo(headX - 4.0 * scale + eyeOffX, eyeY - 3.3 * scale);
      c.lineTo(headX - 1.0 * scale + eyeOffX, eyeY - 1.9 * scale);
      c.moveTo(headX + 4.0 * scale + eyeOffX, eyeY - 3.3 * scale);
      c.lineTo(headX + 1.0 * scale + eyeOffX, eyeY - 1.9 * scale);
    } else {
      c.moveTo(headX - 3.8 * scale + eyeOffX, eyeY - 2.3 * scale - browLift * 0.6);
      c.lineTo(headX - 0.9 * scale + eyeOffX, eyeY - 2.7 * scale - browLift * 0.6);
      c.moveTo(headX + 0.9 * scale + eyeOffX, eyeY - 2.2 * scale);
      c.lineTo(headX + 3.9 * scale + eyeOffX, eyeY - 3.2 * scale - browLift * 1.15);
    }
    c.stroke();

    const mouthY = headY + 3.4 * scale;
    if (isSpeaking || isKaigang) {
      const openAmt = (0.5 + 0.55 * Math.abs(Math.sin(now * 0.024 + (isPrimary ? 0 : 1.1)))) * 2.3 * scale;
      c.fillStyle = '#fef08a';
      c.beginPath();
      c.ellipse(headX + dir * 1.0 * scale, mouthY, 2.1 * scale, Math.max(0.8, openAmt), 0, 0, Math.PI * 2);
      c.fill();
    } else {
      c.strokeStyle = '#cbd5e1';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(headX - 1.8 * scale, mouthY);
      c.lineTo(headX + 1.8 * scale, mouthY);
      c.stroke();
    }

    // Cold Sweat Drop 💦 when Inner Real OS is exposed!
    if (showOS && isSpeaking) {
      const dropSlide = ((now * 0.015) % 4) * scale * 0.55;
      const dropX = headX - dir * (headR + 3.2 * scale);
      const dropY = headY - 2.2 * scale + dropSlide;
      c.fillStyle = '#38bdf8';
      c.beginPath();
      c.moveTo(dropX, dropY - 3.5 * scale);
      c.quadraticCurveTo(dropX + 2.8 * scale, dropY + 1.2 * scale, dropX, dropY + 3.1 * scale);
      c.quadraticCurveTo(dropX - 2.8 * scale, dropY + 1.2 * scale, dropX, dropY - 3.5 * scale);
      c.fill();
      if (!compact) {
        c.font = `${Math.max(10, Math.round(10.5 * scale))}px sans-serif`;
        c.textAlign = 'center';
        c.fillText('💦', headX - dir * (headR + 8.5 * scale), headY - 3 * scale);
      }
    }

    c.restore();
    return { headX, headY: headY - headR, shoulderX, shoulderY };
  }

  // Full v2 Stage Renderer
  window.drawQipashuoWorld = drawQipashuoWorld = function (W, H) {
    const w = state.world;
    if (!w || w.mode !== 'qipashuo_debate') return;
    const now = performance.now();
    w.visRedVotes = (w.visRedVotes ?? w.redVotes) + (w.redVotes - (w.visRedVotes ?? w.redVotes)) * 0.22;
    if (w.barPulse > 0) w.barPulse = Math.max(0, w.barPulse - 0.045);

    // 1. Broadcast Obsidian Backdrop + Crossed Red/Blue Stage Spotlights
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#0b0c14');
    bgGrad.addColorStop(0.55, '#131728');
    bgGrad.addColorStop(1, '#08090f');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    const redSpot = ctx.createRadialGradient(W * 0.22, H * 0.30, 8, W * 0.22, H * 0.36, W * 0.44);
    redSpot.addColorStop(0, 'rgba(225, 29, 72, 0.25)');
    redSpot.addColorStop(1, 'rgba(225, 29, 72, 0)');
    ctx.fillStyle = redSpot;
    ctx.fillRect(0, 0, W, H);

    const blueSpot = ctx.createRadialGradient(W * 0.78, H * 0.30, 8, W * 0.78, H * 0.36, W * 0.44);
    blueSpot.addColorStop(0, 'rgba(37, 99, 235, 0.25)');
    blueSpot.addColorStop(1, 'rgba(37, 99, 235, 0)');
    ctx.fillStyle = blueSpot;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    const compact = W < 460;
    const padX = Math.max(8, W * 0.022);

    // 2. Top Real-Time Red-Blue Tug-of-War Vote Bar
    const barY = compact ? 4 : Math.max(6, H * 0.018);
    const barH = compact ? 18 : Math.max(22, Math.min(29, H * 0.068));
    const barW = W - padX * 2;
    const redRatio = Math.max(0.06, Math.min(0.94, (w.visRedVotes || 50) / 100));
    const splitX = padX + barW * redRatio;

    drawRoundRectPath(ctx, padX, barY, barW, barH, barH / 2);
    ctx.fillStyle = '#1e3a8a';
    ctx.fill();

    ctx.save();
    drawRoundRectPath(ctx, padX, barY, barW, barH, barH / 2);
    ctx.clip();
    const rGrad = ctx.createLinearGradient(padX, 0, splitX, 0);
    rGrad.addColorStop(0, '#be123c');
    rGrad.addColorStop(1, '#f43f5e');
    ctx.fillStyle = rGrad;
    ctx.fillRect(padX, barY, splitX - padX, barH);

    const bGrad = ctx.createLinearGradient(splitX, 0, padX + barW, 0);
    bGrad.addColorStop(0, '#3b82f6');
    bGrad.addColorStop(1, '#1d4ed8');
    ctx.fillStyle = bGrad;
    ctx.fillRect(splitX, barY, padX + barW - splitX, barH);

    const baseSplitX = padX + barW * (w.initialRed / 100);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(baseSplitX, barY);
    ctx.lineTo(baseSplitX, barY + barH);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    drawRoundRectPath(ctx, padX, barY, barW, barH, barH / 2);
    ctx.strokeStyle = w.barPulse > 0.15 ? '#fde047' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = w.barPulse > 0.15 ? 2.0 : 1.1;
    ctx.stroke();

    for (let i = w.barSparks.length - 1; i >= 0; i--) {
      const sp = w.barSparks[i];
      sp.ox += sp.dx;
      sp.oy += sp.dy;
      sp.life -= 0.06;
      if (sp.life <= 0) { w.barSparks.splice(i, 1); continue; }
      ctx.save();
      ctx.globalAlpha = sp.life;
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(splitX + sp.ox, barY + barH / 2 + sp.oy, 2.1 * sp.life + 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.font = `900 ${compact ? 8.8 : 10.8}px Inter, "PingFang SC", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff1f2';
    ctx.textAlign = 'left';
    ctx.fillText(compact ? `正方 ${w.redVotes}` : `🔴 正方(红) ${w.redVotes}票`, padX + 9, barY + barH / 2);
    ctx.fillStyle = '#eff6ff';
    ctx.textAlign = 'right';
    ctx.fillText(compact ? `${w.blueVotes} 反方` : `${w.blueVotes}票 反方(蓝) 🔵`, padX + barW - 9, barY + barH / 2);

    const pillW = compact ? 58 : 78, pillH = barH + 3;
    drawRoundRectPath(ctx, W / 2 - pillW / 2, barY - 1.5, pillW, pillH, pillH / 2);
    ctx.fillStyle = '#090a10';
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.font = `900 ${compact ? 10 : 12.4}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(`${w.redVotes} : ${w.blueVotes}`, W / 2, barY + barH / 2 + 0.5);

    // Sub-header Topic + Net Swing Pill
    const subY = barY + barH + (compact ? 9.5 : 13);
    const netText = w.redSwing > 0
      ? `🔥 红方净翻 +${w.redSwing} 票`
      : (w.blueSwing > 0 ? `⚡ 蓝方净翻 +${w.blueSwing} 票` : `⚖️ 净跑票 ±0 (${w.initialRed}:${w.initialBlue})`);
    const netCol = w.redSwing > 0 ? '#fda4af' : (w.blueSwing > 0 ? '#93c5fd' : '#fde68a');

    ctx.font = `800 ${compact ? 8 : 10}px Inter, "PingFang SC", sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f4f4f5';
    const topicPrefix = w.topic.isCustom ? '🔥 自定义辩题' : `🎤 辩题#${w.topicIdx + 1}`;
    const topicLabel = compact ? `${topicPrefix}: ${w.topic.shortTitle}` : `${topicPrefix}: ${w.topic.title}`;
    ctx.fillText(topicLabel, padX, subY, W * (compact ? 0.58 : 0.63));

    ctx.font = `900 ${compact ? 7.8 : 9.4}px "JetBrains Mono", "PingFang SC", sans-serif`;
    const nw = Math.min(W * 0.37, ctx.measureText(netText).width + 12);
    const nx = W - padX - nw;
    drawRoundRectPath(ctx, nx, subY - 7.5, nw, 15, 7.5);
    ctx.fillStyle = w.redSwing > 0 ? 'rgba(190,18,60,0.36)' : (w.blueSwing > 0 ? 'rgba(29,78,216,0.36)' : 'rgba(39,39,42,0.85)');
    ctx.fill();
    ctx.strokeStyle = netCol;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = netCol;
    ctx.textAlign = 'center';
    ctx.fillText(netText, nx + nw / 2, subY, nw - 6);

    // 3. UPPER-MIDDLE STICKMAN DEBATER PODIUM STAGE + PUBLIC SPEECH + OVERHEAD PURPLE COMIC CLOUD INNER OS!
    const stageTopY = subY + (compact ? 8 : 11);
    const stageH = H * (compact ? 0.51 : 0.52);
    const centerGap = compact ? 26 : 52;
    const colW = (W - padX * 2 - centerGap) / 2;
    const leftX = padX;
    const rightX = W - padX - colW;
    const isKaigangRound = w.round === 2 || (w.stickmanAnim && w.stickmanAnim.mode === 'KAIGANG' && w.roundCode === 'R2');

    const drawStickmanCamp = (side, x0, bubble, seats) => {
      const isRed = side === 'RED';
      const isActive = w.activeSide === side;
      const mainCol = isRed ? '#f43f5e' : '#3b82f6';
      const tacObj = QPS_TACTICS[bubble.tactic] || QPS_TACTICS['数据实锤'];

      // (A) Top Public Statement Bubble
      const pubH = Math.round(stageH * (compact ? 0.34 : 0.33));
      drawRoundRectPath(ctx, x0, stageTopY, colW, pubH, 8);
      ctx.fillStyle = isActive ? 'rgba(19, 22, 35, 0.95)' : 'rgba(13, 15, 24, 0.86)';
      ctx.fill();
      ctx.strokeStyle = bubble.shatter ? '#fde047' : (isActive ? mainCol : 'rgba(255,255,255,0.14)');
      ctx.lineWidth = isActive ? 1.8 : 1.0;
      ctx.stroke();

      const tagH = compact ? 12 : 15;
      const tagTxt = `${tacObj.icon} ${tacObj.label}`;
      ctx.font = `800 ${compact ? 7.3 : 8.8}px Inter, "PingFang SC", sans-serif`;
      const tagW = ctx.measureText(tagTxt).width + 8;
      drawRoundRectPath(ctx, x0 + 5, stageTopY + 3.5, tagW, tagH, 4);
      ctx.fillStyle = tacObj.bg;
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.fillText(tagTxt, x0 + 9, stageTopY + 3.5 + tagH / 2 + 0.5);

      if (bubble.swingDelta > 0) {
        const swTxt = `${bubble.shatter ? '⚡破防' : '跑票'}+${bubble.swingDelta}`;
        const swW = ctx.measureText(swTxt).width + 8;
        drawRoundRectPath(ctx, x0 + colW - swW - 5, stageTopY + 3.5, swW, tagH, 4);
        ctx.fillStyle = bubble.shatter ? 'rgba(234,179,8,0.28)' : 'rgba(255,255,255,0.08)';
        ctx.fill();
        ctx.fillStyle = bubble.shatter ? '#fde047' : mainCol;
        ctx.textAlign = 'center';
        ctx.fillText(swTxt, x0 + colW - swW / 2 - 5, stageTopY + 3.5 + tagH / 2 + 0.5);
      }

      const bodyFontPx = compact ? 7.7 : Math.max(9.0, Math.min(10.4, W * 0.0124));
      ctx.font = `600 ${bodyFontPx}px Inter, "PingFang SC", sans-serif`;
      ctx.fillStyle = '#f4f4f5';
      ctx.textAlign = 'left';
      const lines = wrapCanvasTextLines(ctx, bubble.text, colW - 12, compact ? 2 : 3);
      lines.forEach((ln, li) => {
        ctx.fillText(ln, x0 + 6, stageTopY + tagH + (compact ? 9.5 : 11.5) + li * (bodyFontPx * 1.25));
      });

      // (B) Lower Podium Lectern + Animated Stickman Debaters
      const podiumDeskH = Math.max(compact ? 13 : 20, Math.round(stageH * 0.10));
      const podiumDeskY = stageTopY + stageH - podiumDeskH;
      const stickBaseY = podiumDeskY + 1;
      const stickScale = compact ? 0.68 : Math.max(0.95, Math.min(1.26, stageH / 182));

      const orderedSeats = isRed ? [seats[0], seats[1]] : [seats[1], seats[0]];
      let speakingHead = null;
      orderedSeats.forEach((sIdx, slotPos) => {
        const ag = state.agents[sIdx];
        if (!ag) return;
        const isInner = isRed ? slotPos === 1 : slotPos === 0;
        let sx = x0 + (slotPos === 0 ? colW * 0.27 : colW * 0.74);
        if (isKaigangRound && isInner) {
          // Step right up to center edge for face-to-face nose-pointing Kaigang!
          sx = isRed ? (x0 + colW - (compact ? 10 : 18)) : (x0 + (compact ? 10 : 18));
        }
        const speakingNow = w.activeSpeakerSeat === sIdx;
        const hInfo = drawAnimatedStickmanDebater(ctx, {
          x: sx,
          y: stickBaseY,
          scale: stickScale,
          side,
          isPrimary: sIdx === seats[0],
          isSpeaking: speakingNow,
          isKaigang: isKaigangRound && isInner,
          showOS: Boolean(state.qpsShowInnerOS),
          now,
          compact
        });
        if (speakingNow || (!speakingHead && isInner)) speakingHead = hInfo;
      });

      // Illuminated Broadcast Lectern Front
      drawRoundRectPath(ctx, x0, podiumDeskY, colW, podiumDeskH, 6);
      const pGrad = ctx.createLinearGradient(x0, podiumDeskY, x0, podiumDeskY + podiumDeskH);
      pGrad.addColorStop(0, isRed ? 'rgba(159, 18, 57, 0.94)' : 'rgba(30, 64, 175, 0.94)');
      pGrad.addColorStop(1, 'rgba(12, 14, 22, 0.98)');
      ctx.fillStyle = pGrad;
      ctx.fill();
      ctx.strokeStyle = mainCol;
      ctx.lineWidth = isActive ? 1.8 : 1.1;
      ctx.stroke();

      // Microphone stands on lectern corners + Strict Official Model Full Nameplates
      orderedSeats.forEach((sIdx, slotPos) => {
        const ag = state.agents[sIdx];
        if (!ag) return;
        const sx = x0 + (slotPos === 0 ? colW * 0.27 : colW * 0.74);
        const speakingNow = w.activeSpeakerSeat === sIdx;
        ctx.font = `800 ${compact ? 6.8 : 8.8}px "JetBrains Mono", "PingFang SC", sans-serif`;
        ctx.fillStyle = speakingNow ? '#fef08a' : '#f8fafc';
        ctx.textAlign = 'center';
        ctx.fillText(getQipashuoFullModelTitle(ag), sx, podiumDeskY + podiumDeskH / 2 + 0.5, colW * 0.48);
      });

      // (C) Overhead Purple Comic Cloud Thought Bubble (脑内真实OS反差) above Stickman's Head!
      if (state.qpsShowInnerOS && bubble.os) {
        const cloudW = colW - (compact ? 6 : 12);
        const cloudH = Math.round(stageH * (compact ? 0.19 : 0.195));
        const cloudCX = x0 + colW / 2;
        const cloudCY = stageTopY + pubH + (compact ? 3.5 : 5.5) + cloudH / 2;
        drawPurpleComicCloud(
          ctx,
          cloudCX,
          cloudCY,
          cloudW,
          cloudH,
          speakingHead ? speakingHead.headX : cloudCX,
          speakingHead ? speakingHead.headY : (cloudCY + cloudH),
          compact
        );
        const osFont = compact ? 6.9 : Math.max(8.0, Math.min(9.3, W * 0.011));
        ctx.font = `700 ${osFont}px Inter, "PingFang SC", sans-serif`;
        ctx.fillStyle = '#f5d0fe';
        ctx.textAlign = 'left';
        const osLines = wrapCanvasTextLines(ctx, `💦[脑内真实OS] ${bubble.os}`, cloudW - 14, 2);
        osLines.forEach((ln, li) => {
          const baseLineY = cloudCY - (osLines.length > 1 ? osFont * 0.56 : 0) + li * (osFont * 1.18);
          ctx.fillText(ln, cloudCX - cloudW / 2 + 7, baseLineY);
        });
      }
    };

    drawStickmanCamp('RED', leftX, w.redBubble, w.redSeats);
    drawStickmanCamp('BLUE', rightX, w.blueBubble, w.blueSeats);

    // Center R2 Kaigang High-Voltage Lightning Sparks (`⚡开杠`) or Round / Lock Countdown Badge
    const midX = W / 2;
    const clashY = stageTopY + stageH * 0.72;
    if (isKaigangRound) {
      ctx.save();
      // Twin jagged lightning bolts clashing in center gap
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = compact ? 2.0 : 2.8;
      ctx.beginPath();
      const boltTop = clashY - (compact ? 18 : 28);
      const boltBot = clashY + (compact ? 16 : 25);
      ctx.moveTo(midX + 5, boltTop);
      ctx.lineTo(midX - 8, clashY - 5);
      ctx.lineTo(midX + 7, clashY + 1);
      ctx.lineTo(midX - 6, boltBot);
      ctx.stroke();

      // Radiating electric spark rays
      for (let s = 0; s < 8; s++) {
        const ang = (now * 0.014 + (s * Math.PI) / 4) % (Math.PI * 2);
        const r1 = compact ? 9 : 14;
        const r2 = r1 + (compact ? 4 : 7) + Math.sin(now * 0.03 + s) * 2.5;
        ctx.strokeStyle = s % 2 === 0 ? '#fef08a' : (s % 4 === 1 ? '#fb7185' : '#60a5fa');
        ctx.lineWidth = 1.45;
        ctx.beginPath();
        ctx.moveTo(midX + Math.cos(ang) * r1, clashY + Math.sin(ang) * r1);
        ctx.lineTo(midX + Math.cos(ang) * r2, clashY + Math.sin(ang) * r2);
        ctx.stroke();
      }

      const kgW = compact ? 42 : 58, kgH = compact ? 15 : 20;
      drawRoundRectPath(ctx, midX - kgW / 2, clashY - kgH / 2, kgW, kgH, kgH / 2);
      ctx.fillStyle = '#713f12';
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = `900 ${compact ? 8 : 10.2}px "JetBrains Mono", "PingFang SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('⚡开杠', midX, clashY + 0.5);
      ctx.restore();
    } else {
      let liveCd = w.countdownSec;
      if (w.countdownActive && state.running && w.countdownStartMs > 0) {
        const elapsed = Math.floor((now - w.countdownStartMs) / 1000);
        liveCd = Math.max(1, w.countdownSec - elapsed);
      }
      const centerTag = w.votesLocked ? '🔒锁票' : (w.countdownActive ? `⏱️${liveCd}s` : `${w.roundCode}·VS`);
      const cw = compact ? 38 : 50, ch = compact ? 15 : 19;
      drawRoundRectPath(ctx, midX - cw / 2, clashY - ch / 2, cw, ch, ch / 2);
      ctx.fillStyle = w.countdownActive ? '#7c2d12' : '#18181b';
      ctx.fill();
      ctx.strokeStyle = w.countdownActive ? '#fde047' : '#71717a';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = `900 ${compact ? 7.4 : 8.8}px "JetBrains Mono", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(centerTag, midX, clashY + 0.5);
    }

    // Logic Shatter Floating Stamp
    if (w.shatterBanner && (now < w.shatterBanner.until || (!state.running && w.round === 2))) {
      const sb = w.shatterBanner;
      const sbTxt = `⚡ 逻辑破防 [${sb.flaw}] · 吸走 +${sb.swung} 票!`;
      ctx.font = `900 ${compact ? 8.0 : 10.0}px Inter, "PingFang SC", sans-serif`;
      const sbW = Math.min(W - 20, ctx.measureText(sbTxt).width + 16);
      const sbY = stageTopY + stageH - (compact ? 21 : 28);
      drawRoundRectPath(ctx, midX - sbW / 2, sbY - 8.5, sbW, 17, 8.5);
      ctx.fillStyle = 'rgba(24, 20, 10, 0.95)';
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.textAlign = 'center';
      ctx.fillText(sbTxt, midX, sbY + 0.5);
    }

    // 4. LOWER 100-SEAT AUDIENCE SEA WITH MINI STICKMEN + WAVING GLOWING LIGHT-STICKS & PLACARDS!
    const seaTopY = stageTopY + stageH + (compact ? 5 : 8);
    const seaBotY = H - (compact ? 17 : 22);
    const seaH = Math.max(38, seaBotY - seaTopY);
    const rows = 5, cols = 20;
    const rowStep = seaH / rows;
    const seatPositions = new Array(100);
    const seatHitboxes = [];

    for (const seat of w.audience) {
      if (seat.displaySide !== seat.side && now >= (seat.flipAt || 0)) {
        seat.displaySide = seat.side;
      }
      const r = seat.row, c = seat.col;
      const normX = (c / (cols - 1)) * 2 - 1;
      const rowPad = padX + (4 - r) * (W * 0.007);
      const usableW = W - rowPad * 2;
      const sx = rowPad + ((c + 0.5) / cols) * usableW;
      const curveLift = (normX * normX) * (compact ? 2 : 4.5);
      const sy = seaTopY + (r + 0.54) * rowStep - curveLift;
      seatPositions[seat.id] = { sx, sy };

      const cellW = usableW / cols;
      seatHitboxes.push({
        seatId: seat.id,
        x: sx - cellW * 0.48,
        y: sy - rowStep * 0.48,
        w: cellW * 0.96,
        h: rowStep * 0.96
      });

      const flashing = now < (seat.flashUntil || 0) && now >= (seat.flipAt || 0);
      const isSelected = state.qpsSelectedSeatId === seat.id;
      const lampCol = seat.displaySide === 'RED' ? '#f43f5e' : (seat.displaySide === 'BLUE' ? '#3b82f6' : '#71717a');
      const headR = Math.max(2.0, Math.min(4.0, cellW * 0.20)) * (flashing ? 1.24 : 1.0);

      // Synchronized defection wave when flipping lights!
      const flipDir = seat.displaySide === 'RED' ? -1 : 1;
      const waveAngle = flashing
        ? flipDir * 0.45 + Math.sin(now * 0.035 + c * 0.4) * 0.65
        : Math.sin(now * 0.0045 + c * 0.32 + r * 0.5) * 0.18;

      ctx.save();
      ctx.fillStyle = flashing
        ? 'rgba(254, 240, 138, 0.76)'
        : (seat.displaySide === 'RED' ? 'rgba(244, 63, 94, 0.22)' : 'rgba(59, 130, 246, 0.22)');
      ctx.beginPath();
      ctx.arc(sx, sy, headR * 2.05, 0, Math.PI * 2);
      ctx.fill();

      if (isSelected) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, headR * 2.35, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Mini Stickman Head + Spine + Raised Arm Waving Light-Stick
      ctx.fillStyle = '#e4e4e7';
      ctx.beginPath();
      ctx.arc(sx, sy - headR * 0.55, headR * 0.66, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = Math.max(0.95, headR * 0.35);
      ctx.beginPath();
      ctx.moveTo(sx, sy + headR * 0.08);
      ctx.lineTo(sx, sy + headR * 1.32);
      const stickHandX = sx + Math.sin(waveAngle) * headR * 1.7 + headR * 0.8;
      const stickHandY = sy - headR * 1.35 - (flashing ? headR * 0.45 : 0);
      ctx.moveTo(sx, sy + headR * 0.42);
      ctx.lineTo(stickHandX, stickHandY);
      ctx.stroke();

      // Glowing Light-Stick Wand
      ctx.strokeStyle = flashing ? '#fef08a' : lampCol;
      ctx.lineWidth = Math.max(1.4, headR * 0.52);
      ctx.beginPath();
      ctx.moveTo(stickHandX, stickHandY);
      ctx.lineTo(stickHandX + Math.sin(waveAngle) * headR * 0.95, stickHandY - headR * 1.25);
      ctx.stroke();

      // Chest Vote Placard
      drawRoundRectPath(ctx, sx - headR * 0.88, sy + headR * 0.32, headR * 1.76, headR * 0.98, 1.8);
      ctx.fillStyle = flashing ? '#fef08a' : lampCol;
      ctx.fill();
      ctx.restore();
    }

    // Floating audience short comments
    for (let i = w.floatingComments.length - 1; i >= 0; i--) {
      const fc = w.floatingComments[i];
      if (state.running) fc.life -= 0.011;
      if (fc.life <= 0) { w.floatingComments.splice(i, 1); continue; }
      const pos = seatPositions[fc.seatId] || { sx: W * 0.5, sy: seaTopY + seaH * 0.4 };
      const floatY = pos.sy - (1 - fc.life) * 22 - 8;
      ctx.save();
      ctx.globalAlpha = Math.min(1, fc.life * 1.7);
      ctx.font = `800 ${compact ? 7.5 : 9.0}px Inter, "PingFang SC", sans-serif`;
      const tw = Math.min(W - 16, ctx.measureText(fc.text).width + 12);
      const bx = Math.max(8, Math.min(W - tw - 8, pos.sx - tw / 2));
      const by = Math.max(seaTopY - 10, floatY - 14);
      drawRoundRectPath(ctx, bx, by, tw, 15, 7.5);
      ctx.fillStyle = 'rgba(9, 10, 16, 0.94)';
      ctx.fill();
      ctx.strokeStyle = fc.side === 'RED' ? '#fb7185' : '#60a5fa';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.fillText(fc.text, bx + tw / 2, by + 8, tw - 6);
      ctx.restore();
    }

    // 5. Bottom Stage Interactive Footer
    const footY = H - (compact ? 9.5 : 11.5);
    ctx.font = `700 ${compact ? 7.0 : 8.6}px Inter, "PingFang SC", sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#a1a1aa';
    const legendStr = compact
      ? '点席位查理由 · 📊数据 💧共情 💼打工 🛠️实用 🌶️反骨'
      : '💡点击任意观众席查看跑票理由 ｜ 📊数据派 · 💧共情派 · 💼打工人 · 🛠️实用派 · 🌶️反骨派';
    ctx.fillText(legendStr, padX, footY, W * 0.55);

    const btnH = compact ? 13 : 16;
    const bBlueW = compact ? 48 : 72;
    const bRedW = compact ? 48 : 72;
    const bOsW = compact ? 40 : 60;
    const bBlueX = W - padX - bBlueW;
    const bRedX = bBlueX - 4 - bRedW;
    const bOsX = bRedX - 4 - bOsW;
    const bTop = footY - btnH / 2 - 0.5;

    drawRoundRectPath(ctx, bOsX, bTop, bOsW, btnH, 4);
    ctx.fillStyle = state.qpsShowInnerOS ? 'rgba(147, 51, 234, 0.38)' : 'rgba(39, 39, 42, 0.85)';
    ctx.fill();
    ctx.strokeStyle = state.qpsShowInnerOS ? '#c084fc' : '#52525b';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = state.qpsShowInnerOS ? '#f3e8ff' : '#d4d4d8';
    ctx.textAlign = 'center';
    ctx.fillText(compact ? '💦OS' : (state.qpsShowInnerOS ? '💦OS:开' : '💦OS:关'), bOsX + bOsW / 2, footY);

    drawRoundRectPath(ctx, bRedX, bTop, bRedW, btnH, 4);
    ctx.fillStyle = '#be123c';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(compact ? '🔴投红' : '🔴101号投红', bRedX + bRedW / 2, footY);

    drawRoundRectPath(ctx, bBlueX, bTop, bBlueW, btnH, 4);
    ctx.fillStyle = '#1d4ed8';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(compact ? '🔵投蓝' : '🔵101号投蓝', bBlueX + bBlueW / 2, footY);

    w.hitRegions = {
      osBtn: { x: bOsX, y: bTop, w: bOsW, h: btnH },
      voteRedBtn: { x: bRedX, y: bTop, w: bRedW, h: btnH },
      voteBlueBtn: { x: bBlueX, y: bTop, w: bBlueW, h: btnH },
      seats: seatHitboxes
    };
  };

  // 5. Seat Click Attribution Modal + 4-Round SVG Live Vote Swing Chart + Battle Report JSON Exporter
  function inspectQpsAudienceSeat(seatId) {
    const w = state.world;
    if (!w || w.mode !== 'qipashuo_debate' || !Array.isArray(w.audience)) return null;
    const seat = w.audience[Number(seatId)];
    if (!seat) return null;
    state.qpsSelectedSeatId = seat.id;
    renderQpsSeatReasonModal(seat);
    renderQpsV2AnalyticsPanel();
    return {
      seatNumber: seat.id + 1,
      persona: seat.personaName,
      initialSide: seat.initialSide || 'BLUE',
      currentSide: seat.side,
      flipCount: seat.flipCount || 0,
      lastFlipRound: seat.lastFlipRound || 'R0',
      triggeredBy: seat.lastTriggerSpeaker || '赛前摸底',
      reason: seat.reason
    };
  }

  function renderQpsSeatReasonModal(seat) {
    let modal = document.getElementById('qpsSeatReasonModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'qpsSeatReasonModal';
      modal.className = 'hidden fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3';
      document.body.appendChild(modal);
    }
    const isRed = seat.side === 'RED';
    const initSideLabel = (seat.initialSide || seat.side) === 'RED' ? '🔴 红方(正方)' : '🔵 蓝方(反方)';
    const curSideLabel = isRed ? '🔴 红方(正方)' : '🔵 蓝方(反方)';
    modal.innerHTML = `
      <div class="tactical-bevel rounded-2xl max-w-md w-full p-4 border ${isRed ? 'border-rose-500/60' : 'border-blue-500/60'} bg-[#0e1018] text-zinc-100 space-y-3 shadow-2xl">
        <div class="flex items-center justify-between gap-2 border-b border-zinc-800 pb-2">
          <div class="flex items-center gap-2 min-w-0">
            <span class="px-2 py-0.5 rounded text-xs font-black ${isRed ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white'}">第 ${seat.id + 1} 号观众席</span>
            <span class="text-xs font-bold text-amber-300 truncate">${seat.personaIcon} ${seat.personaName}</span>
          </div>
          <button id="btnCloseQpsSeatModal" type="button" class="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200">✕ 关闭</button>
        </div>
        <div class="grid grid-cols-3 gap-2 text-[11px] font-mono-code">
          <div class="p-2 rounded-lg bg-zinc-900/90 border border-zinc-800">
            <div class="text-zinc-400">R0 初始阵营</div>
            <div class="font-bold mt-0.5">${initSideLabel}</div>
          </div>
          <div class="p-2 rounded-lg bg-zinc-900/90 border border-zinc-800">
            <div class="text-zinc-400">当前亮灯</div>
            <div class="font-bold mt-0.5">${curSideLabel}</div>
          </div>
          <div class="p-2 rounded-lg bg-zinc-900/90 border border-zinc-800">
            <div class="text-zinc-400">累计跑票</div>
            <div class="font-bold text-amber-300 mt-0.5">${seat.flipCount || 0} 次 (${seat.lastFlipRound || 'R0'})</div>
          </div>
        </div>
        <div class="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1">
          <div class="text-[11px] font-bold text-purple-300">💬 观众投票理由（触发辩手：${seat.lastTriggerSpeaker || '赛前摸底'}）</div>
          <p id="qpsSeatReasonText" class="text-xs text-zinc-200 leading-relaxed">${seat.reason || ''}</p>
        </div>
      </div>
    `;
    modal.classList.remove('hidden');
    const closeBtn = document.getElementById('btnCloseQpsSeatModal');
    if (closeBtn) closeBtn.onclick = () => modal.classList.add('hidden');
    modal.onclick = (ev) => {
      if (ev.target === modal) modal.classList.add('hidden');
    };
  }

  function buildVoteSwingSvgMarkup(w) {
    const stages = ['R0', 'R1', 'R2', 'R3'];
    const stageTitles = { R0: 'R0摸底', R1: 'R1立论', R2: 'R2开杠', R3: 'R3终局' };
    const histMap = {};
    (w.voteHistory || []).forEach((h) => { histMap[h.key] = h; });
    if (!histMap.R0) histMap.R0 = { key: 'R0', red: w.initialRed, blue: w.initialBlue };

    const svgW = 360, svgH = 104;
    const padL = 28, padR = 16, padT = 16, padB = 22;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;
    const xAt = (idx) => padL + (idx / (stages.length - 1)) * plotW;
    const yAt = (val) => padT + ((100 - Math.max(0, Math.min(100, val))) / 100) * plotH;

    const activePts = [];
    stages.forEach((st, idx) => {
      if (histMap[st]) {
        activePts.push({
          key: st,
          label: stageTitles[st],
          x: xAt(idx),
          red: histMap[st].red,
          blue: histMap[st].blue,
          ry: yAt(histMap[st].red),
          by: yAt(histMap[st].blue)
        });
      }
    });

    const redPoly = activePts.map((p) => `${p.x.toFixed(1)},${p.ry.toFixed(1)}`).join(' ');
    const bluePoly = activePts.map((p) => `${p.x.toFixed(1)},${p.by.toFixed(1)}`).join(' ');
    const y50 = yAt(50).toFixed(1);

    return `
      <svg id="qpsVoteSwingSvgChart" viewBox="0 0 ${svgW} ${svgH}" class="w-full h-24 block select-none" role="img" aria-label="四轮跑票折线趋势图">
        <rect x="0" y="0" width="${svgW}" height="${svgH}" rx="8" fill="#090a10" />
        <line x1="${padL}" y1="${padT}" x2="${svgW - padR}" y2="${padT}" stroke="rgba(255,255,255,0.07)" stroke-width="1" />
        <line x1="${padL}" y1="${y50}" x2="${svgW - padR}" y2="${y50}" stroke="rgba(251,191,36,0.35)" stroke-dasharray="3 3" stroke-width="1" />
        <line x1="${padL}" y1="${padT + plotH}" x2="${svgW - padR}" y2="${padT + plotH}" stroke="rgba(255,255,255,0.09)" stroke-width="1" />
        <text x="5" y="${padT + 4}" fill="#71717a" font-size="8.5" font-family="JetBrains Mono, monospace">100</text>
        <text x="9" y="${Number(y50) + 3}" fill="#fbbf24" font-size="8.5" font-family="JetBrains Mono, monospace">50</text>
        <text x="13" y="${padT + plotH + 3}" fill="#71717a" font-size="8.5" font-family="JetBrains Mono, monospace">0</text>
        ${stages.map((st, i) => `
          <line x1="${xAt(i).toFixed(1)}" y1="${padT}" x2="${xAt(i).toFixed(1)}" y2="${padT + plotH}" stroke="rgba(255,255,255,0.05)" stroke-width="1" />
          <text x="${xAt(i).toFixed(1)}" y="${svgH - 6}" text-anchor="middle" fill="#a1a1aa" font-size="9" font-weight="700">${stageTitles[st]}</text>
        `).join('')}
        ${activePts.length > 1 ? `<polyline fill="none" stroke="#f43f5e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="${redPoly}" />` : ''}
        ${activePts.length > 1 ? `<polyline fill="none" stroke="#3b82f6" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" points="${bluePoly}" />` : ''}
        ${activePts.map((p) => `
          <circle cx="${p.x.toFixed(1)}" cy="${p.ry.toFixed(1)}" r="3.4" fill="#f43f5e" stroke="#fff1f2" stroke-width="1.1" />
          <text x="${p.x.toFixed(1)}" y="${Math.max(10, p.ry - 5).toFixed(1)}" text-anchor="middle" fill="#fda4af" font-size="8.5" font-weight="800" font-family="JetBrains Mono, monospace">${p.red}</text>
          <circle cx="${p.x.toFixed(1)}" cy="${p.by.toFixed(1)}" r="3.4" fill="#3b82f6" stroke="#eff6ff" stroke-width="1.1" />
          <text x="${p.x.toFixed(1)}" y="${Math.min(padT + plotH + 10, p.by + 11).toFixed(1)}" text-anchor="middle" fill="#93c5fd" font-size="8.5" font-weight="800" font-family="JetBrains Mono, monospace">${p.blue}</text>
        `).join('')}
      </svg>
    `;
  }

  function buildQipashuoBattleReportPayload() {
    const w = state.world;
    if (!w || w.mode !== 'qipashuo_debate') return null;
    const winSide = w.winSide || (w.redSwing > w.blueSwing ? 'RED' : (w.blueSwing > w.redSwing ? 'BLUE' : (w.redVotes >= w.blueVotes ? 'RED' : 'BLUE')));
    return {
      schema: 'motionarena.qipashuo.report.v2',
      exportedAt: new Date().toISOString(),
      topic: {
        index: w.topicIdx + 1,
        id: w.topic.id,
        isCustom: Boolean(w.topic.isCustom),
        title: w.topic.title,
        redStance: w.topic.redStance,
        blueStance: w.topic.blueStance
      },
      roundCode: w.roundCode,
      votesLocked: Boolean(w.votesLocked),
      scoreboard: {
        initialRed: w.initialRed,
        initialBlue: w.initialBlue,
        currentRed: w.redVotes,
        currentBlue: w.blueVotes,
        redNetSwing: w.redSwing,
        blueNetSwing: w.blueSwing,
        leadingSide: winSide
      },
      debaters: state.agents.map((a, idx) => ({
        seat: idx + 1,
        role: a.role,
        camp: (w.redSeats || [0, 2]).includes(idx) ? 'RED' : 'BLUE',
        officialModelName: getQipashuoFullModelTitle(a),
        personalSwing: a.qpsPersonalSwing || 0,
        lastPublicSpeech: a.speech || '',
        lastInnerOS: a.secret || ''
      })),
      fourRoundVoteSwingHistory: w.voteHistory || [],
      personaBreakdown: QPS_PERSONAS.map((p) => ({
        id: p.id,
        name: p.name,
        redCount: w.audience.filter((s) => s.persona === p.id && s.side === 'RED').length,
        blueCount: w.audience.filter((s) => s.persona === p.id && s.side === 'BLUE').length
      })),
      audienceSeats: w.audience.map((s) => ({
        seatNumber: s.id + 1,
        persona: s.personaName,
        initialSide: s.initialSide || s.side,
        finalSide: s.side,
        flipCount: s.flipCount || 0,
        lastFlipRound: s.lastFlipRound || 'R0',
        triggeredBy: s.lastTriggerSpeaker || '赛前摸底直觉',
        reason: s.reason || ''
      }))
    };
  }

  function exportQipashuoBattleReportJson() {
    const payload = buildQipashuoBattleReportPayload();
    if (!payload) return null;
    window.__lastQpsExportedReport = payload;
    const jsonStr = JSON.stringify(payload, null, 2);
    try {
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `qipashuo_v2_report_${payload.topic.id}_${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (_) {}
    if (typeof showToast === 'function') showToast('📥 已导出本局《AI 奇葩说》v2 完整战报 JSON！');
    return payload;
  }

  function renderQpsV2AnalyticsPanel() {
    const box = document.getElementById('qpsV2AnalyticsBox');
    const w = state.world;
    if (!box || !w || w.mode !== 'qipashuo_debate') return;
    const selSeat = (typeof state.qpsSelectedSeatId === 'number' && w.audience[state.qpsSelectedSeatId])
      ? w.audience[state.qpsSelectedSeatId]
      : w.audience.find((s) => (s.flipCount || 0) > 0) || w.audience[0];
    box.innerHTML = `
      <div class="grid grid-cols-1 md:grid-cols-12 gap-2 pt-1.5 border-t border-zinc-800/90">
        <div class="md:col-span-7 rounded-xl bg-zinc-950/90 border border-zinc-800 p-2 space-y-1 min-w-0">
          <div class="flex items-center justify-between gap-1 text-[10.5px]">
            <span class="font-black text-zinc-200 truncate">📈 四轮跑票折线趋势 (R0→R1→R2→R3)</span>
            <span class="font-mono-code text-zinc-400 shrink-0">🔴${w.redVotes} : 🔵${w.blueVotes}</span>
          </div>
          ${buildVoteSwingSvgMarkup(w)}
        </div>
        <div class="md:col-span-5 rounded-xl bg-zinc-950/90 border border-zinc-800 p-2 flex flex-col justify-between gap-1.5 min-w-0">
          <div class="space-y-1 min-w-0">
            <div class="flex items-center justify-between gap-1">
              <span class="text-[10.5px] font-black text-amber-300 truncate">🪑 观众跑票理由 (#${selSeat.id + 1} ${selSeat.personaIcon}${selSeat.personaName})</span>
              <button id="btnQpsInspectSeatModal" type="button" class="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] font-bold text-zinc-200 shrink-0">详情弹窗</button>
            </div>
            <p id="qpsInlineSeatReason" class="text-[10.5px] text-zinc-300 leading-snug break-words">${selSeat.reason}</p>
          </div>
          <div class="flex items-center justify-between gap-1.5 pt-1 border-t border-zinc-800/80">
            <span class="text-[10px] text-zinc-400 truncate">点击舞台任意观众小人查看归因</span>
            <button id="btnQpsExportBattleJson" type="button" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-black shrink-0">📥 导出战报 JSON</button>
          </div>
        </div>
      </div>
    `;
    const bModal = document.getElementById('btnQpsInspectSeatModal');
    if (bModal) bModal.onclick = () => inspectQpsAudienceSeat(selSeat.id);
    const bExp = document.getElementById('btnQpsExportBattleJson');
    if (bExp) bExp.onclick = () => exportQipashuoBattleReportJson();
  }

  // 6. Upgrade Qipashuo Control HUD with Custom Debate Topic Input + 开辩 Button + SVG Swing Chart + JSON Export
  const _origRenderBespokeBottomHud = renderBespokeBottomHud;
  window.renderBespokeBottomHud = renderBespokeBottomHud = function () {
    _origRenderBespokeBottomHud();
    const g = typeof curGame === 'function' ? curGame() : null;
    const w = state.world;
    if (!g || !g.cfg || g.cfg.mode !== 'qipashuo_debate' || !w || w.mode !== 'qipashuo_debate') return;
    const qpsHud = document.getElementById('qpsInteractiveHud');
    if (!qpsHud) return;

    if (!document.getElementById('qpsCustomTopicRow')) {
      const customRow = document.createElement('div');
      customRow.id = 'qpsCustomTopicRow';
      customRow.className = 'flex flex-wrap sm:flex-nowrap items-center gap-1.5 min-w-0';
      customRow.innerHTML = `
        <span class="px-2 py-1 rounded-md bg-purple-950/80 border border-purple-500/40 text-purple-200 text-[10.5px] font-black shrink-0">✍️ 自定义辩题</span>
        <input id="qpsCustomTopicInput" type="text" maxlength="72" value="${(state.qpsLastCustomInput || '').replace(/"/g, '&quot;')}" placeholder="输入任意辩题（如：伴侣查手机该不该给密码？）立即开局..." class="flex-1 min-w-0 bg-zinc-950 border border-zinc-700 focus:border-purple-400 text-zinc-100 text-[11px] rounded-lg px-2.5 py-1.5 focus:outline-none" />
        <button id="btnQpsStartCustomTopic" type="button" class="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black shrink-0">开辩</button>
      `;
      qpsHud.appendChild(customRow);

      const analyticsWrap = document.createElement('div');
      analyticsWrap.id = 'qpsV2AnalyticsBox';
      qpsHud.appendChild(analyticsWrap);

      const btnStart = document.getElementById('btnQpsStartCustomTopic');
      const inpCustom = document.getElementById('qpsCustomTopicInput');
      if (btnStart && inpCustom) {
        const triggerCustom = () => applyCustomQipashuoTopic(inpCustom.value);
        btnStart.onclick = triggerCustom;
        inpCustom.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            triggerCustom();
          }
        });
      }
    }
    renderQpsV2AnalyticsPanel();
  };

  // 7. Capture-Phase Canvas Pointer Listener for Audience Seat Attribution Click
  if (typeof canvas !== 'undefined' && canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      const g = typeof curGame === 'function' ? curGame() : null;
      const w = state.world;
      if (!g || g.engine !== 'social' || !w || w.mode !== 'qipashuo_debate' || state.batchRunning) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const hr = w.hitRegions || {};
      const hit = (r) => r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
      if (hit(hr.osBtn) || hit(hr.voteRedBtn) || hit(hr.voteBlueBtn)) return;
      if (Array.isArray(hr.seats)) {
        for (const sh of hr.seats) {
          if (hit(sh)) {
            e.stopImmediatePropagation();
            e.preventDefault();
            inspectQpsAudienceSeat(sh.seatId);
            return;
          }
        }
      }
    }, true);
  }

  // 8. Expose SDK Methods on `window.MotionArena`
  if (window.MotionArena) {
    window.MotionArena.setCustomQipashuoTopic = applyCustomQipashuoTopic;
    window.MotionArena.inspectQpsSeat = inspectQpsAudienceSeat;
    window.MotionArena.exportQipashuoReportJson = exportQipashuoBattleReportJson;
  }

  // Re-initialize if Qipashuo happened to be active prior to defer execution
  if (state.world && state.world.mode === 'qipashuo_debate') {
    initQipashuoDebate(state.world.cfg);
    renderBespokeBottomHud();
  }
})();
