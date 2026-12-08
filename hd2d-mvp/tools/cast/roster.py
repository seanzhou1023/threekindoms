# 群英荟萃 (mods/qunying): the cast beyond the original 237, one entry per figure, in art-id order (1000 + index; assets/ai/cast.json).
# Read by tools/cast/build_pack.py (officers.json, cast.json, the pack README) and tools/cast/gen_art.py (portrait prompts).
# Fields: name, sex, src (正史 / 演义 / 戏曲·传说 …), grp (costume palette: 魏 蜀 吴 群 汉 蛮 晋),
# appear: ('initial', city) | ('search', city, year) | ('join', faction-ruler, year), death,
# hp, war, int, loyalty, virtue, level, weapon (0–7 剑, 8–15 刀, 16–23 枪), armor (0–7), army (平/山/水), soldiers, look,
# bio (zh, for the research notes) and desc (en, the portrait subject).
R = []
def a(name, sex, src, grp, appear, death, hp, war, int_, loy, vir, lvl, weapon, armor, army, soldiers=0, look=None, bio='', desc=''):
    R.append(dict(name=name, sex=sex, src=src, grp=grp, appear=appear, death=death, hp=hp, war=war, int=int_, loyalty=loy, virtue=vir,
                  level=lvl, weapon=weapon, armor=armor, army=army, soldiers=soldiers, look=look, bio=bio, desc=desc))

# ---------------- 群雄 ----------------
a('孙坚', 'm', '正史·演义', '吴', ('search', '长沙', 189), 191, 92, 92, 72, 80, 85, 3, 11, 3, '水',
  bio='字文台，吴郡富春人，长沙太守。讨董时先登破华雄、入洛阳得传国玺，后攻刘表时于岘山中伏身亡。孙策、孙权之父，人称"江东之虎"。',
  desc='Sun Jian, the Tiger of Jiangdong, a powerful general in his late thirties with a bold square face, fierce eyes and a short black beard; a red turban-headcloth (chi ze) tied over his topknot, red-lacquered lamellar armour with gold trim and a tiger-head belt plaque, a broad single-edged Han dao (the Gu Ding blade) held upright at his side')
a('袁术', 'm', '正史·演义', '群', ('search', '扬州', 191), 199, 70, 62, 58, 40, 30, 3, 2, 3, '平',
  bio='字公路，袁绍从弟。据南阳、寿春，得传国玺后于寿春僭号称帝，奢侈无度，众叛亲离，呕血而死。',
  desc='Yuan Shu, a vain aristocrat warlord who proclaimed himself emperor, plump soft face with a thin curled moustache and haughty half-closed eyes, an ornate imperial-style tall black-and-gold crown cap (mian-like but without bead curtains), luxurious layered yellow-and-crimson silk robes embroidered with dragons, a jade seal in one hand, smug arrogant smile')
a('公孙瓒', 'm', '正史·演义', '群', ('search', '辽东', 189), 199, 88, 86, 56, 50, 52, 3, 20, 3, '山',
  bio='字伯珪，辽西令支人。镇守幽州抗击乌桓，组建"白马义从"，号称"白马将军"。界桥之战败于袁绍，易京楼自焚。',
  desc='Gongsun Zan, the White Horse General of the northern frontier, tall and handsome with a strong jaw and neat moustache, a polished silver-white helmet with a white horsehair plume, white-and-silver lamellar armour over a pale robe, a white fur-lined cape, holding a long double-headed iron spear upright')
a('刘表', 'm', '正史·演义', '群', ('search', '荆州', 190), 208, 60, 40, 72, 60, 82, 3, 2, 0, '水',
  bio='字景升，山阳高平人，"八俊"之一。单骑入荆州，镇抚襄阳近二十年，开立学官、保境安民，然多疑少断。',
  desc='Liu Biao, the scholarly governor of Jing province, a dignified man in his fifties with a long well-kept grey-streaked beard and calm hesitant eyes, a black official jin xian guan hat, layered blue-grey scholar-official robes with a jade belt pendant, holding a bamboo scroll, gentle cautious expression, no armour')
a('陶谦', 'm', '正史·演义', '群', ('search', '徐州', 189), 194, 55, 42, 60, 60, 78, 2, 0, 0, '平',
  bio='字恭祖，丹杨人，徐州牧。曹嵩在其境内遇害，曹操两度东征徐州。临终"三让徐州"于刘备。',
  desc='Tao Qian, the elderly governor of Xu province, a frail kindly old man with a long white beard and white brows, a black official guan hat, plain brown-and-ochre layered robes, leaning on a wooden staff, worn tired benevolent expression, no armour')
a('孔融', 'm', '正史·演义', '群', ('search', '青州', 190), 208, 45, 30, 82, 70, 88, 2, 0, 0, '平',
  bio='字文举，孔子二十世孙，"建安七子"之首，北海相。幼时"让梨"传为美谈，恃才傲物，屡忤曹操被杀。',
  desc='Kong Rong, Confucius\'s descendant and leading literatus, a lean elegant scholar in his forties with a neat goatee and proud, witty eyes, a tall black scholar guan hat, flowing pale ivory and dark blue Confucian robes with wide sleeves, holding a writing brush and a scroll, faintly mocking smile, no armour')
a('张鲁', 'm', '正史·演义', '群', ('initial', '汉中'), 216, 62, 45, 76, 50, 86, 2, 2, 0, '山', 500,
  bio='字公祺，五斗米道第三代天师，雄据汉中近三十年，设义舍、宽刑政，政教合一。后降曹操。',
  desc='Zhang Lu, Celestial Master of the Five Pecks of Rice Taoist sect ruling Hanzhong, a serene middle-aged man with a long thin black beard and calm mystic eyes, a black Taoist lotus crown on his topknot, layered dark indigo and yellow Taoist robes embroidered with cloud and trigram patterns, holding a horsetail whisk, no armour')
a('刘繇', 'm', '正史·演义', '群', ('search', '建业', 194), 197, 55, 48, 62, 60, 72, 2, 2, 0, '水',
  bio='字正礼，东莱牟平人，汉室宗亲，扬州刺史。据曲阿，为孙策所败，退走豫章病卒。',
  desc='Liu Yao, an imperial-clan inspector of Yang province, a refined man in his forties with a careful trimmed beard and anxious eyes, a black official guan hat, slate-blue official robes with a light leather cuirass over them, a sheathed straight sword at his belt')
a('张绣', 'm', '正史·演义', '群', ('search', '新野', 194), 207, 85, 84, 60, 70, 62, 3, 18, 3, '山',
  bio='武威祖厉人，张济族子，号"北地枪王"。据宛城，用贾诩之计大破曹操，曹昂、典韦战死。后归曹操。',
  desc='Zhang Xiu, the spear king of the northwest who ambushed Cao Cao at Wancheng, a lean fierce young general with sharp cheekbones and a thin moustache, a bronze helmet with a dark red tassel, dark iron lamellar armour with fur at the collar, holding a long hooked spear upright, cold determined gaze')
a('张燕', 'm', '正史', '群', ('search', '并州', 189), 220, 86, 82, 52, 55, 55, 2, 18, 2, '山',
  bio='常山真定人，本姓褚，黑山军首领，因剽悍敏捷号"飞燕"，拥众百万，后归曹操封安国亭侯。',
  desc='Zhang Yan "the Flying Swallow", leader of the Black Mountain bandit army, a wiry agile mountain chief with a rugged weather-beaten face, wild black hair tied with a black headband and a short scruffy beard, black leather and iron-scale armour over dark rough clothing, a black cloak, a long spear, cunning grin')
a('王朗', 'm', '正史·演义', '魏', ('search', '建安', 192), 228, 50, 30, 75, 70, 72, 2, 0, 0, '水',
  bio='字景兴，东海郯人，会稽太守，败于孙策后归曹，历仕魏三朝至司徒。演义中被诸葛亮阵前骂死。',
  desc='Wang Lang, an aged Wei minister and classical scholar, a thin old man with a long white beard and a self-important look, a tall black court guan hat, layered deep purple and black court robes with a jade tablet (hu) held before his chest, no armour')
a('士燮', 'm', '正史', '群', ('search', '交州', 189), 226, 60, 40, 78, 65, 88, 3, 2, 0, '水',
  bio='字威彦，交趾太守，治理交州四十余年，兴学重儒，岭南安定，后世尊为"南交学祖"。',
  desc='Shi Xie, the long-ruling scholar-governor of the far southern Jiaozhi, a genial elderly man with a white moustache and goatee and wise kind eyes, a black guan hat, light teal and cream robes suited to the tropics, a bamboo book in hand, gentle smile, no armour')
a('袁尚', 'm', '正史·演义', '群', ('join', '袁绍', 195), 207, 76, 72, 55, 85, 60, 2, 18, 3, '山',
  bio='字显甫，袁绍幼子，貌美受宠，继承河北。与兄袁谭相争，为曹操所破，投辽东被公孙康所杀。',
  desc='Yuan Shang, Yuan Shao\'s favoured handsome youngest son, a young aristocrat with fine features, a thin moustache and a proud slightly spoiled look, a gilded crested helmet, crimson-and-gold ornate armour with a silk cape, holding a long spear')
a('刘琦', 'm', '正史·演义', '群', ('search', '荆州', 200), 209, 45, 35, 60, 80, 78, 2, 0, 0, '水',
  bio='刘表长子，受继母蔡氏排挤，用诸葛亮"上屋抽梯"之计出守江夏，赤壁战后为荆州刺史，不久病卒。',
  desc='Liu Qi, Liu Biao\'s sickly eldest son, a pale gentle young man with thin cheeks, sad earnest eyes and a wisp of a moustache, a black scholar cap, pale blue layered robes, holding a scroll, melancholy expression, no armour')
a('蔡瑁', 'm', '正史·演义', '群', ('search', '荆州', 190), 208, 70, 66, 64, 55, 35, 2, 2, 2, '水',
  bio='字德珪，襄阳名族，刘表妻弟，掌荆州水军，拥立刘琮降曹。演义中因蒋干盗书被曹操所杀。',
  desc='Cai Mao, the scheming naval commander of Jing province, a sly middle-aged man with narrow shifty eyes, a thin pointed beard, a dark helmet, dark blue lamellar naval armour with a sea-wave motif cloak, a straight sword at his hip, calculating smirk')
a('黄祖', 'm', '正史·演义', '群', ('search', '江夏', 189), 208, 72, 68, 50, 65, 40, 2, 18, 2, '水',
  bio='刘表部将，江夏太守。部下射杀孙坚，与孙氏结下世仇，镇守江夏多年，208年为孙权所灭。',
  desc='Huang Zu, the grim veteran governor of Jiangxia, a stocky scowling man in his fifties with a thick grey beard and heavy brows, a battered iron helmet, dark iron lamellar armour over a brown robe, holding a long spear, suspicious hostile glare')

# ---------------- 汉臣 ----------------
a('王允', 'm', '正史·演义', '汉', ('initial', '长安'), 192, 48, 25, 85, 30, 80, 3, 0, 0, '平', 200,
  bio='字子师，太原祁县人，东汉司徒。表面侍奉董卓，暗中策反吕布诛杀董卓。演义中设"连环计"，以貂蝉离间董、吕。',
  desc='Wang Yun, the loyal Han minister Situ who plotted Dong Zhuo\'s death, a dignified old man with a long silver beard and resolute, worried eyes, a tall black court guan hat, deep crimson and black Han court robes, holding a jade tablet, grave determined expression, no armour')
a('卢植', 'm', '正史·演义', '汉', ('search', '幽州', 189), 192, 66, 62, 82, 80, 90, 3, 2, 0, '平',
  bio='字子干，涿郡涿县人，大儒，刘备、公孙瓒之师。曾为北中郎将讨黄巾，刚正不阿，力阻董卓废帝。',
  desc='Lu Zhi, the great Confucian scholar-general and teacher of Liu Bei, a tall upright man in his fifties with a long black-and-grey beard and stern righteous eyes, a black scholar guan hat, dark scholar robes with a light lamellar cuirass over them, a straight sword at his belt, a scroll in his hand')
a('皇甫嵩', 'm', '正史·演义', '汉', ('search', '长安', 189), 195, 75, 80, 78, 85, 85, 3, 18, 3, '平',
  bio='字义真，安定朝那人，东汉名将。平定黄巾起义主力，官至太尉，仁厚爱兵。',
  desc='Huangfu Song, the Han general who crushed the Yellow Turbans, a dignified veteran in his late fifties with a grey beard and calm commanding eyes, a Han officer\'s crested helmet, burnished bronze-and-red lamellar armour with a red cape, holding a long spear and a commander\'s banner')
a('朱儁', 'm', '正史·演义', '汉', ('search', '洛阳', 189), 195, 72, 76, 70, 82, 78, 3, 11, 3, '平',
  bio='字公伟，会稽上虞人，东汉名将，与皇甫嵩共平黄巾，后在洛阳、长安间与董卓旧部周旋。',
  desc='Zhu Jun, the Han general and Yellow Turban suppressor, a sturdy man in his fifties with a square face, a short grey beard and steady eyes, a dark iron helmet with a red plume, dark red-brown lamellar armour, a long-hafted Han glaive held upright')
a('蔡邕', 'm', '正史·演义', '汉', ('search', '洛阳', 189), 192, 40, 15, 88, 70, 85, 2, 0, 0, '平',
  bio='字伯喈，陈留圉县人，东汉大文学家、书法家、音乐家，创"飞白"书，制焦尾琴。蔡琰之父，因叹董卓之死下狱而卒。',
  desc='Cai Yong, the great Han calligrapher, musician and historian, a refined old scholar with a long white beard and gentle, sorrowful eyes, a black scholar guan hat, layered ivory and grey scholar robes, holding a guqin zither (the Scorched-Tail qin) in his arms, no armour')

# ---------------- 吕布麾下 / 徐州 ----------------
a('陈宫', 'm', '正史·演义', '群', ('search', '兖州', 190), 199, 60, 52, 90, 80, 70, 3, 2, 0, '平',
  bio='字公台，东郡人。迎曹操入兖州，后背曹迎吕布，为其首席谋士，下邳城破不降，从容就死。',
  desc='Chen Gong, Lu Bu\'s proud and principled strategist, a lean intense man in his forties with a sharp face, a thin black beard and piercing eyes, a black scholar guan hat, dark grey and deep red scholar robes, holding a folded war map, defiant unyielding expression, no armour')
a('高顺', 'm', '正史·演义', '群', ('initial', '洛阳'), 199, 88, 85, 60, 90, 72, 3, 18, 3, '平', 800,
  bio='吕布部将，清白有威严，不饮酒，所统七百余兵号"陷阵营"，每战必克。下邳城破与吕布同死。',
  desc='Gao Shun, commander of the elite Formation Breakers, a stern incorruptible general in his thirties with a hard square face, a short black beard and unsmiling eyes, a heavy dark iron helmet with cheek guards, black lacquered lamellar armour, holding a long spear upright, disciplined grim bearing')
a('陈登', 'm', '正史·演义', '群', ('search', '徐州', 193), 209, 60, 55, 85, 65, 82, 2, 2, 0, '水',
  bio='字元龙，下邳淮浦人，广陵太守。助曹操擒吕布，治广陵有方，两破孙策军，年三十九病卒。',
  desc='Chen Deng, the brilliant governor of Guangling, a confident man in his thirties with a lively clever face and a short moustache, a black official cap, grey-blue robes with a light leather cuirass, a sword at his belt, holding a fan, knowing smile')

# ---------------- 奇人 ----------------
a('华佗', 'm', '正史·演义', '群', ('search', '豫州', 190), 208, 70, 20, 80, 60, 95, 2, 0, 0, '平',
  bio='字元化，沛国谯县人，东汉神医，发明麻沸散、创五禽戏。演义中为关羽刮骨疗毒，后为曹操所杀。',
  desc='Hua Tuo, the legendary physician, a vigorous elderly man with a long white beard, rosy healthy cheeks and kind bright eyes, a simple dark cloth headwrap, plain hemp-brown and green robes, a medicine gourd and herb basket on his back, holding a bundle of medicinal herbs, warm compassionate smile, no armour')
a('司马徽', 'm', '正史·演义', '群', ('search', '荆州', 194), 208, 55, 15, 95, 50, 92, 2, 0, 0, '平',
  bio='字德操，颍川阳翟人，号"水镜先生"，隐居襄阳，善识人，向刘备荐"卧龙、凤雏"。',
  desc='Sima Hui "Mr. Water Mirror", a serene hermit sage, an old man with a long white beard and gentle discerning eyes, a simple black scholar\'s cloth cap, loose pale grey-green hermit robes, holding a feather fan or a bamboo staff, tranquil amused smile, no armour')
a('左慈', 'm', '正史·演义', '群', ('search', '扬州', 200), 240, 80, 40, 96, 30, 70, 3, 1, 0, '平',
  bio='字元放，庐江人，东汉方士，相传通晓遁甲、变化之术。演义中屡次戏弄曹操。',
  desc='Zuo Ci, the mysterious Taoist immortal magician, an ageless hermit with a long flowing white beard, bright uncanny eyes and a sly smile, wearing a green bamboo-leaf Taoist robe with a black crane-feather cloak, a Taoist hairpin crown, one foot lame, holding a white horsetail whisk, wisps of mist around him')
a('于吉', 'm', '正史·演义', '群', ('search', '建安', 195), 200, 60, 20, 90, 40, 80, 2, 0, 0, '平',
  bio='琅琊人，东汉道士，往来吴会，烧香读道书、制符水治病，吴人多事之，为孙策所杀。',
  desc='Yu Ji, the revered wandering Taoist healer of Wu, a gaunt very old man with a long thin white beard and calm otherworldly eyes, white Taoist robes, a simple Taoist topknot crown, holding a holy-water gourd and a bamboo slip book of Taoist scripture, faint smoke of incense')

# ---------------- 南蛮 ----------------
a('木鹿大王', 'm', '演义', '蛮', ('search', '永昌', 198), 226, 82, 80, 40, 55, 40, 2, 10, 2, '山',
  bio='八纳洞洞主，演义第90回登场，骑白象、能呼风唤雨、驱使虎豹豺狼，为孟获助战，被诸葛亮以喷火木兽破之。',
  desc='King Mulu of the Banan cave, a southern Nanman sorcerer-king, dark tanned skin, wild curly hair, gold bead and pearl necklaces draped across a bare-shouldered tribal tunic of red and gold, a beast-skin cloak, two large curved broadswords at his waist, holding a ritual bell, mystic menacing gaze; Nanman tribal costume of the far southwest, not Chinese armour')
a('带来洞主', 'm', '演义', '蛮', ('search', '永昌', 197), 230, 75, 72, 35, 60, 40, 2, 18, 2, '山',
  bio='孟获之妻祝融夫人之弟，演义中数度为孟获出谋助战，引木鹿大王、兀突骨等相助。',
  desc='Chief Dailai, brother-in-law of Meng Huo, a stocky young Nanman warrior with tanned skin, a feathered tribal headdress over braided black hair, bronze armlets and earrings, a leopard-skin over a woven tribal tunic, holding a long barbed spear, eager reckless grin')
a('朵思大王', 'm', '演义', '蛮', ('search', '云南', 198), 225, 70, 62, 60, 50, 35, 2, 11, 2, '山',
  bio='秃龙洞洞主，演义中助孟获守毒泉之地（哑泉、灭泉、黑泉、柔泉），后被蜀军所擒。',
  desc='King Duosi of the Tulong cave, guardian of the poisoned springs, a gaunt older Nanman chieftain with dark skin, a shrewd wrinkled face, a headdress of bones and dark feathers, a dark green tribal robe with snake motifs, bone necklaces, holding a curved glaive, cunning sly look')

# ---------------- 晋 ----------------
a('羊祜', 'm', '正史·演义', '晋', ('search', '洛阳', 209), 278, 70, 70, 90, 85, 95, 4, 2, 3, '水',
  bio='字叔子，泰山南城人，镇守荆州，轻裘缓带、以德怀远，与陆抗"羊陆之交"传为佳话，临终举荐杜预，奠定灭吴之基。',
  desc='Yang Hu, the benevolent Jin commander of Jing province, a handsome gentle man in his forties with a neat beard and kind wise eyes, a black scholar guan hat, a light fur-trimmed robe with a loose sash instead of armour ("light furs and loose belt"), deep blue and black robes, holding a scroll, serene humane expression')
a('杜预', 'm', '正史·演义', '晋', ('search', '长安', 210), 284, 60, 55, 92, 85, 85, 4, 2, 0, '水',
  bio='字元凯，京兆杜陵人，博学多通，号"杜武库"，注《左传》。继羊祜镇荆州，统帅大军灭吴，"势如破竹"出于其口。',
  desc='Du Yu, the scholar-general who conquered Wu, a lean studious man in his forties with a thin beard and keen intelligent eyes, a black scholar cap, dark blue and black Jin-dynasty robes with a light cuirass, holding a bamboo-slip copy of the Zuo Zhuan, poised confident look; he could not ride or shoot, so no heavy weapon')

# ---------------- 魏 ----------------
a('荀攸', 'm', '正史·演义', '魏', ('search', '洛阳', 190), 214, 55, 40, 94, 85, 82, 3, 0, 0, '平',
  bio='字公达，荀彧之侄，曹操"谋主"，前后献奇策十二，破吕布、斩颜良文丑、平河北多赖其谋。外愚内智。',
  desc='Xun You, Cao Cao\'s quiet master strategist, a composed modest man in his forties with a plain calm face, a neat short beard and deep thoughtful eyes, a black scholar guan hat, dark violet and black scholar robes, hands folded in his sleeves holding a closed fan, reserved inscrutable expression, no armour')
a('满宠', 'm', '正史·演义', '魏', ('search', '兖州', 191), 242, 72, 72, 84, 88, 76, 3, 2, 3, '水',
  bio='字伯宁，山阳昌邑人，以执法严明著称，后镇守合肥数十年，筑合肥新城，屡挫吴军。',
  desc='Man Chong, the stern Wei magistrate and defender of Hefei, a hard-faced man in his forties with a severe jaw, a short black beard and unyielding eyes, a dark iron helmet, violet-black lamellar armour over a dark robe, a sword at his side, one hand on a city-wall battlement')
a('钟繇', 'm', '正史·演义', '魏', ('search', '长安', 190), 230, 58, 30, 84, 84, 82, 3, 0, 0, '平',
  bio='字元常，颍川长社人，坐镇关中安抚马腾、韩遂，官至太傅。楷书之祖，与王羲之并称"钟王"。',
  desc='Zhong Yao, Wei grand tutor and father of regular-script calligraphy, a distinguished man in his fifties with a long neat black-grey beard and refined eyes, a tall black court guan hat, layered dark violet court robes, holding a writing brush over a sheet of paper, cultured composed expression, no armour')
a('陈群', 'm', '正史·演义', '魏', ('search', '豫州', 194), 236, 52, 30, 86, 86, 80, 2, 0, 0, '平',
  bio='字长文，颍川许昌人，创"九品中正制"，曹魏重臣，与司马懿等同受遗诏辅政。',
  desc='Chen Qun, the Wei statesman who devised the Nine-Rank system, an orderly earnest man in his forties with a neat goatee and serious eyes, a black court guan hat, dark violet official robes with a jade tablet, upright formal posture, no armour')
a('曹纯', 'm', '正史·演义', '魏', ('initial', '豫州'), 210, 82, 78, 62, 95, 70, 2, 18, 3, '平', 800,
  bio='字子和，曹仁之弟，统领曹操精锐骑兵"虎豹骑"，长坂坡追击刘备、南皮斩袁谭。',
  desc='Cao Chun, commander of the elite Tiger and Leopard Cavalry, a fit noble cavalry officer in his thirties with a lean face, a short moustache and alert eyes, a helmet crested with a tiger-tail plume, violet-black lamellar armour with a tiger-and-leopard pelt cape, holding a long spear')
a('曹昂', 'm', '正史·演义', '魏', ('join', '曹操', 190), 197, 76, 70, 66, 99, 85, 2, 2, 2, '平',
  bio='字子脩，曹操长子，宛城之战张绣反叛时，将自己的战马让给父亲，力战而死。',
  desc='Cao Ang, Cao Cao\'s devoted eldest son, a handsome dutiful young man around twenty with a gentle clean-shaven face and earnest brave eyes, a violet-crested helmet, violet-and-black lamellar armour over a pale robe, a straight sword drawn, loyal resolute expression')
a('曹冲', 'm', '正史·演义', '魏', ('join', '曹操', 200), 208, 30, 10, 92, 99, 88, 1, 0, 0, '平',
  bio='字仓舒，曹操爱子，自幼聪慧仁爱，"曹冲称象"家喻户晓，年十三病卒。',
  desc='Cao Chong, Cao Cao\'s prodigy son, a bright-eyed boy of about twelve with a round clever face and his hair in a child\'s double topknot, a small violet silk robe with a jade pendant, holding a small wooden boat model, curious delighted look, no armour')
a('李通', 'm', '正史·演义', '魏', ('search', '豫州', 192), 209, 82, 78, 55, 85, 75, 2, 18, 2, '平',
  bio='字文达，江夏平春人，以侠义闻于江汝，镇守汝南，官渡之战时拒袁绍招诱，坚守不贰。',
  desc='Li Tong, the chivalrous Wei general of Runan, a broad-shouldered man in his thirties with a frank bold face and a short thick beard, a dark helmet with a violet tassel, violet-brown lamellar armour, holding a long spear, steadfast expression')
a('臧霸', 'm', '正史·演义', '魏', ('search', '徐州', 192), 228, 85, 80, 58, 75, 70, 2, 18, 2, '平',
  bio='字宣高，泰山华县人，泰山诸将之首，先从吕布后归曹操，镇守青徐二州数十年。',
  desc='Zang Ba, chief of the Taishan warlords, a rugged powerful man in his thirties with a weathered face, a thick black beard and fierce eyes, an iron helmet with a short plume, dark iron and violet lamellar armour, holding a long spear, tough confident look')
a('夏侯尚', 'm', '正史·演义', '魏', ('join', '曹操', 196), 226, 74, 72, 72, 92, 70, 2, 2, 2, '平',
  bio='字伯仁，夏侯渊之侄，曹丕挚友，征南大将军，与曹真等攻江陵，平定上庸。',
  desc='Xiahou Shang, Cao Pi\'s close friend and Wei southern commander, a handsome refined general in his thirties with a neat short beard and confident eyes, a violet-crested helmet, polished violet-and-black lamellar armour, a straight sword at his side')
a('曹爽', 'm', '正史·演义', '魏', ('join', '曹操', 205), 249, 60, 52, 40, 80, 45, 2, 2, 3, '平',
  bio='字昭伯，曹真之子，与司马懿同受遗诏辅政，专权骄奢，高平陵之变后被诛。',
  desc='Cao Shuang, the arrogant Wei regent, a soft well-fed nobleman in his thirties with a pampered face, a thin moustache and complacent eyes, an ornate gold-trimmed violet court robe over gilded ceremonial armour, a jewelled sword, self-satisfied look')
a('王基', 'm', '正史·演义', '魏', ('search', '青州', 202), 261, 72, 70, 86, 85, 78, 3, 2, 3, '平',
  bio='字伯舆，东莱曲城人，曹魏名将，平定诸葛诞淮南之乱居功甚伟，多有识见。',
  desc='Wang Ji, a capable late-Wei general and scholar, a calm middle-aged man with a neat black beard and perceptive eyes, a black helmet with a violet plume, dark violet lamellar armour over scholar robes, holding a military dispatch scroll')
a('陈泰', 'm', '正史·演义', '魏', ('search', '豫州', 204), 260, 72, 72, 85, 85, 82, 3, 18, 3, '平',
  bio='字玄伯，陈群之子，镇守雍凉，屡挫姜维北伐，为人忠直，因高贵乡公之死悲恸而卒。',
  desc='Chen Tai, the upright Wei general of the western frontier, a serious man in his forties with a lean face, a short beard and steady honest eyes, a dark iron helmet, violet-and-black lamellar armour, holding a long spear')
a('毌丘俭', 'm', '正史·演义', '魏', ('search', '并州', 203), 255, 78, 78, 72, 70, 70, 3, 18, 3, '平',
  bio='字仲恭，河东闻喜人，两度东征高句丽、刻石纪功，后起兵淮南讨司马师，兵败被杀。',
  desc='Guanqiu Jian, the Wei general who conquered Goguryeo, a bold proud man in his forties with a strong face, a full black beard and defiant eyes, a heavy helmet with a violet plume, dark lamellar armour with a fur collar, holding a long spear')
a('诸葛诞', 'm', '正史·演义', '魏', ('search', '青州', 203), 258, 75, 72, 76, 65, 74, 3, 2, 3, '水',
  bio='字公休，琅琊阳都人，诸葛亮族弟，与夏侯玄齐名，镇守淮南，起兵反司马昭，寿春城破被杀。',
  desc='Zhuge Dan, the proud Wei governor of Huainan, a dignified man in his forties with a stern handsome face, a well-groomed beard and intense eyes, a gilded helmet, violet lamellar armour over a dark robe, a straight sword drawn')
a('文钦', 'm', '正史·演义', '魏', ('search', '豫州', 202), 258, 84, 82, 48, 55, 45, 3, 18, 3, '平',
  bio='字仲若，谯郡人，骁勇善战而性情暴躁，与毌丘俭起兵讨司马师，后投吴，被诸葛诞所杀。',
  desc='Wen Qin, a brave but hot-tempered Wei general, a burly man in his forties with a coarse face, a bristling black beard and angry eyes, a dented iron helmet, heavy dark lamellar armour, holding a long spear, scowling')
a('文鸯', 'm', '正史·演义', '魏', ('search', '豫州', 208), 291, 95, 92, 50, 65, 60, 3, 20, 3, '平',
  bio='名俶，小字阿鸯，文钦之子，十八岁时单骑冲阵，七进七出司马师大营，勇冠三军，后仕晋。',
  desc='Wen Yang, the young hero who charged alone through the Wei camp seven times, a powerfully built youth of eighteen with a fierce handsome face, no beard, blazing eyes, a steel helmet with a long black plume, black-and-silver lamellar armour, a steel whip at his belt, holding a long double-hooked spear in a dynamic battle stance')
a('韩浩', 'm', '正史·演义', '魏', ('search', '兖州', 191), 215, 76, 70, 64, 85, 72, 2, 18, 2, '平',
  bio='字元嗣，河内人，以忠勇闻，首倡屯田，与夏侯惇同镇，官至中护军。',
  desc='Han Hao, the loyal Wei commander who proposed military farming colonies, a steady man in his thirties with a square honest face and a short beard, a dark helmet, violet-brown lamellar armour, holding a long spear, a sheaf of grain tied at his belt')

# ---------------- 蜀 ----------------
a('刘禅', 'm', '正史·演义', '蜀', ('join', '刘备', 203), 271, 40, 12, 18, 90, 70, 1, 0, 0, '平',
  bio='字公嗣，小名阿斗，刘备之子，蜀汉后主，在位四十一年。降魏后有"此间乐，不思蜀"之语。',
  desc='Liu Shan (A Dou), the last emperor of Shu Han, a plump easygoing young man with a round soft face, sleepy contented eyes and a faint moustache, an imperial black mian crown with jade bead curtains pushed aside, green-and-gold imperial robes embroidered with dragons, holding a wine cup, carefree vacant smile, no armour')
a('陈到', 'm', '正史', '蜀', ('join', '刘备', 192), 230, 86, 82, 60, 99, 80, 2, 18, 3, '山',
  bio='字叔至，汝南人，自豫州随刘备，名位常亚赵云，统领刘备亲卫"白毦兵"，以忠勇称。',
  desc='Chen Dao, commander of Liu Bei\'s White-Feather Guard, a quiet loyal general in his thirties with a calm strong face and a neat short beard, a helmet crowned with white yak-tail (bai er) plumes, green-and-silver lamellar armour, holding a long spear')
a('霍峻', 'm', '正史·演义', '蜀', ('search', '荆州', 197), 217, 78, 72, 70, 92, 80, 2, 18, 3, '山',
  bio='字仲邈，南郡枝江人，以数百人坚守葭萌城一年，击退刘璋万余大军。',
  desc='Huo Jun, the stalwart defender of Jiameng, a sturdy man in his thirties with a firm face and a short beard, a green-plumed iron helmet, green-and-iron lamellar armour, holding a long spear before a fortress gate, steadfast look')
a('吴班', 'm', '正史·演义', '蜀', ('search', '成都', 194), 235, 75, 72, 50, 80, 60, 2, 18, 2, '山',
  bio='字元雄，陈留人，吴懿族弟，以豪侠著称，随刘备伐吴、随诸葛亮北伐。',
  desc='Wu Ban, a gallant Shu general, an energetic man in his thirties with a bold face and a short black beard, an iron helmet with a green tassel, green-and-dark lamellar armour, holding a long spear, daring grin')
a('马忠', 'm', '正史·演义', '蜀', ('search', '涪陵', 200), 249, 78, 72, 76, 88, 82, 3, 2, 3, '山',
  bio='字德信，巴西阆中人，蜀汉庲降都督，镇抚南中，宽严得宜，深得夷汉之心。',
  desc='Ma Zhong (Dexin), Shu governor-general of the southern lands, a calm generous man in his forties with a broad kind face, a neat black beard and steady eyes, a black helmet with a green plume, green lamellar armour over a dark robe, a straight sword, composed smile')
a('李恢', 'm', '正史·演义', '蜀', ('search', '云南', 196), 231, 64, 58, 80, 85, 78, 2, 2, 0, '山',
  bio='字德昂，建宁俞元人，说降马超归刘备，后任庲降都督，随诸葛亮平定南中。',
  desc='Li Hui, the persuasive Shu envoy and southern governor, a lean clever man in his thirties with an articulate face, a thin moustache and sharp eyes, a black official cap, green-and-ochre robes with a light leather cuirass, a sword at his belt, gesturing as he speaks')
a('刘巴', 'm', '正史', '蜀', ('search', '零陵', 194), 222, 48, 18, 90, 70, 80, 2, 0, 0, '平',
  bio='字子初，零陵烝阳人，清高有才，入蜀后为刘备整顿钱币财政，诸葛亮甚为推重，代法正为尚书令。',
  desc='Liu Ba, the aloof brilliant Shu finance minister, a slender aristocratic man in his thirties with a cool refined face, a thin beard and disdainful eyes, a black official guan hat, layered green and grey official robes, holding a string of Han coins and an abacus-like counting rod set, no armour')
a('罗宪', 'm', '正史', '蜀', ('search', '荆州', 205), 270, 76, 74, 76, 90, 80, 3, 18, 3, '水',
  bio='字令则，襄阳人，蜀汉巴东太守。蜀亡时坚守永安，东吴来攻，以寡敌众固守半年。',
  desc='Luo Xian, the defiant last defender of Yong\'an, a resolute man in his thirties with a lean strong face, a short beard and determined eyes, an iron helmet with a green plume, green-and-iron lamellar armour, holding a long spear on a river fortress wall')
a('霍弋', 'm', '正史', '蜀', ('join', '刘备', 205), 271, 76, 74, 76, 90, 82, 3, 18, 3, '山',
  bio='字绍先，霍峻之子，镇守南中，蜀亡后闻后主东迁，素服哭临三日，仍保南中。',
  desc='Huo Yi, son of Huo Jun and guardian of the southern lands, a dignified young general with a calm loyal face and a thin moustache, a green-plumed helmet, green lamellar armour with a white mourning sash, holding a long spear')
a('傅佥', 'm', '正史·演义', '蜀', ('search', '汉中', 208), 263, 88, 86, 58, 99, 72, 3, 18, 3, '山',
  bio='傅肜之子，蜀汉关中都督，钟会伐蜀时守阳安关，力战至死，父子两代殉国。',
  desc='Fu Qian, the Shu general who died defending Yang\'an Pass, a fierce loyal young warrior with a strong face, a short black beard and burning eyes, a battered helmet with a green plume, green-and-black lamellar armour, holding a long spear with both hands, last-stand intensity')
a('赵统', 'm', '正史', '蜀', ('join', '刘备', 204), 250, 78, 72, 55, 90, 72, 2, 18, 2, '山',
  bio='赵云长子，嗣父爵永昌亭侯，官至虎贲中郎将、督行领军。',
  desc='Zhao Tong, eldest son of Zhao Yun, a handsome earnest young officer resembling his father, clean-shaven, a silver helmet with a small white plume, silver-and-green lamellar armour, holding a long spear')
a('诸葛尚', 'm', '正史·演义', '蜀', ('join', '刘备', 210), 263, 80, 78, 70, 99, 80, 2, 18, 3, '山',
  bio='诸葛瞻之子、诸葛亮之孙，绵竹之战随父死战，叹"父子荷国重恩"，单骑冲阵而死，年十九。',
  desc='Zhuge Shang, grandson of Zhuge Liang, a noble youth of nineteen with a fine clean-shaven face and determined grieving eyes, a silver helmet with a white plume, green-and-white lamellar armour, a white feather emblem on his cape, holding a long spear as he charges')
a('谯周', 'm', '正史·演义', '蜀', ('search', '成都', 200), 270, 50, 15, 88, 50, 70, 2, 0, 0, '平',
  bio='字允南，巴西西充人，蜀中大儒，著《仇国论》，邓艾兵临成都时力劝后主降魏。陈寿之师。',
  desc='Qiao Zhou, the great Confucian scholar of Shu, a plump unassuming man in his fifties with a round face, a thin grey beard and heavy-lidded learned eyes, a black scholar cap, plain dark green scholar robes, holding a bamboo-slip book, mild resigned expression, no armour')

# ---------------- 吴 ----------------
a('张昭', 'm', '正史·演义', '吴', ('join', '孙策', 190), 236, 60, 22, 90, 90, 88, 3, 0, 0, '水',
  bio='字子布，彭城人，孙策临终托孤"内事不决问张昭"，东吴文臣之首，以直谏著称。',
  desc='Zhang Zhao, the senior civil minister of Wu, a stern old statesman with a long white beard, bushy white brows and severe frank eyes, a tall black court guan hat, layered red-brown and black court robes with a jade tablet, uncompromising expression, no armour')
a('张纮', 'm', '正史·演义', '吴', ('join', '孙策', 191), 211, 55, 20, 88, 90, 85, 2, 0, 0, '水',
  bio='字子纲，广陵人，与张昭并称"二张"，为孙策、孙权出谋，建议迁都秣陵（建业）。',
  desc='Zhang Hong, the wise Wu adviser who proposed founding Jianye, a gentle elderly scholar with a long grey beard and thoughtful eyes, a black scholar guan hat, amber and cream scholar robes, holding a scroll and a writing brush, no armour')
a('蒋钦', 'm', '正史·演义', '吴', ('search', '扬州', 194), 219, 85, 80, 55, 90, 70, 2, 18, 2, '水',
  bio='字公奕，九江寿春人，"江表十二虎臣"之一，随孙策平定江东，后与吕蒙同为孙权器重。',
  desc='Jiang Qin, one of the Twelve Tiger Officers of Jiangdong, a strong broad-faced naval warrior in his thirties with a short thick beard and frank eyes, a red headband under an iron helmet, red-and-amber lamellar armour, holding a long spear')
a('丁奉', 'm', '正史·演义', '吴', ('search', '扬州', 200), 271, 90, 85, 68, 92, 72, 3, 2, 3, '水',
  bio='字承渊，庐江安丰人，历仕吴国四代，东兴之战雪中脱甲短兵突袭大破魏军，后诛权臣孙綝。',
  desc='Ding Feng, the veteran Wu general famous for the snowy assault at Dongxing, a seasoned warrior with a lean weathered face, a grey-streaked short beard and keen eyes, red-and-amber lamellar armour with the helmet off, a short broad sword and a small round shield, light snow falling around him')
a('陆抗', 'm', '正史·演义', '吴', ('search', '建业', 208), 274, 75, 76, 92, 95, 90, 4, 2, 3, '水',
  bio='字幼节，陆逊之子，东吴后期柱石，镇守荆州，西陵之战大破晋军，与羊祜相互敬重。',
  desc='Lu Kang, son of Lu Xun and the last pillar of Wu, a refined handsome general in his thirties with a calm scholarly face, a neat short beard and wise eyes, a red-plumed helmet tucked under his arm, red-and-white lamellar armour over a scholar robe, a straight sword')
a('吕岱', 'm', '正史', '吴', ('search', '扬州', 196), 256, 82, 76, 74, 90, 80, 3, 18, 3, '水',
  bio='字定公，广陵海陵人，平定交州、遣使南宣国化至扶南诸国，年逾八十仍领军，享年九十六。',
  desc='Lu Dai, the long-lived Wu pacifier of Jiaozhou, a vigorous old general with a long white beard, sharp energetic eyes and a weathered tanned face, an iron helmet with an amber plume, amber-and-red lamellar armour, holding a long spear')
a('祖茂', 'm', '正史·演义', '吴', ('initial', '江夏'), 200, 80, 74, 48, 95, 72, 2, 11, 2, '水', 600,
  bio='字大荣，吴郡人，孙坚部将，阳人之战孙坚被围，祖茂戴孙坚赤帻引开敌兵，孙坚得脱。',
  desc='Zu Mao, Sun Jian\'s devoted officer, a stout loyal warrior in his thirties with a round honest face and a thick black beard, wearing Sun Jian\'s red turban headcloth, red lamellar armour, holding a pair of short broadswords, brave grin')
a('孙韶', 'm', '正史', '吴', ('join', '孙策', 196), 241, 80, 74, 64, 92, 70, 2, 18, 3, '水',
  bio='字公礼，本姓俞，孙策赐姓孙，镇守广陵京城数十年，边境安宁，魏人敬畏。',
  desc='Sun Shao, the Wu guardian of the Yangtze border, a calm capable general in his thirties with an even face and a short beard, an iron helmet with a red tassel, red-and-amber lamellar armour, holding a long spear on a riverbank fort')
a('孙桓', 'm', '正史·演义', '吴', ('join', '孙策', 200), 223, 80, 76, 68, 92, 72, 2, 18, 3, '水',
  bio='字叔武，孙河之子，夷陵之战中被围夷道坚守，配合陆逊大破刘备。',
  desc='Sun Huan, a young Wu prince-general of Yiling, a handsome spirited youth in his twenties, clean-shaven, a red-plumed silver helmet, red-and-gold lamellar armour, holding a long spear, eager confident expression')
a('阚泽', 'm', '正史·演义', '吴', ('search', '建安', 196), 243, 50, 30, 85, 85, 82, 2, 0, 0, '水',
  bio='字德润，会稽山阴人，家贫好学，佣书以读。演义中赤壁之战前为黄盖献诈降书于曹操。',
  desc='Kan Ze, the learned Wu scholar who delivered Huang Gai\'s false surrender letter, a plain earnest man in his forties with a lean face, a neat beard and quick intelligent eyes, a black scholar cap, simple amber and grey robes, holding a sealed letter, calm brave expression, no armour')
a('贺齐', 'm', '正史', '吴', ('search', '建安', 196), 227, 82, 78, 70, 88, 72, 3, 18, 3, '水',
  bio='字公苗，会稽山阴人，平定山越，善治军，好奢华，军容甲兵鲜明，船舰雕镂。',
  desc='He Qi, the flamboyant Wu general who subdued the Shanyue, a dashing man in his thirties with a sharp moustache and bold eyes, gleaming ornately engraved red-and-gold lamellar armour, a lavish embroidered cape, holding a long spear with a decorated banner')

# ---------------- 女性 ----------------
a('貂蝉', 'f', '演义', '汉', ('search', '长安', 190), 230, 45, 26, 80, 70, 85, 2, 1, 0, '平', look='f-sword',
  bio='演义人物，司徒王允府中歌伎，以"连环计"离间董卓与吕布，促成董卓被诛。中国古代四大美女之一（"闭月"）。正史仅载董卓侍婢与吕布私通。',
  desc='Diaochan, the legendary beauty of the Linked-Rings stratagem, a beautiful young woman about eighteen with an oval face, gentle almond eyes, fine arched brows and red lips; glossy black hair in an elegant high Han chignon with gold hairpins and pearl ornaments; a layered Eastern Han quju robe in rose-red and cream silk with gold cloud borders and long sleeves; holding a round silk fan painted with a crescent moon; quiet, knowing, melancholy expression')
a('孙尚香', 'f', '正史·演义', '吴', ('join', '孙策', 194), 240, 80, 80, 60, 90, 72, 2, 2, 2, '水', look='f-sword',
  bio='孙坚之女、孙权之妹，"才捷刚猛，有诸兄之风"，侍婢百余人皆执刀侍立。嫁刘备，后返吴。演义称孙夫人，京剧称孙尚香。',
  desc='Sun Shangxiang, the martial princess of Wu, a spirited young woman of twenty with a bright confident face, bold eyes, and long black hair in a high ponytail tied with a red ribbon and a gold hairpin; a fitted red-and-gold short lamellar cuirass over a red Han robe with long sleeves gathered at the wrists, a quiver on her back and a recurve bow in one hand, a straight sword at her waist; fearless grin')
a('黄月英', 'f', '正史·传说', '蜀', ('search', '荆州', 196), 234, 55, 30, 92, 85, 80, 3, 0, 0, '平', look='f-sword',
  bio='沔南名士黄承彦之女，诸葛亮之妻。《襄阳记》载其"黄头黑色而才堪相配"；民间传说名"月英"，多才巧思，相传助诸葛亮制木牛流马。',
  desc='Huang Yueying, Zhuge Liang\'s ingenious wife, a clever young woman with a calm intelligent face, bright perceptive eyes, and somewhat unruly dark-brown hair pinned in a simple low chignon with a wooden hairpin; a practical earthy green and ochre Han robe with an apron sash, sleeves tied back; holding a small wooden mechanical ox model and a set of drafting tools; knowing gentle smile')
a('大乔', 'f', '正史·演义', '吴', ('search', '扬州', 194), 230, 45, 20, 60, 80, 82, 1, 0, 0, '水', look='f-sword',
  bio='庐江皖县桥公长女，国色，嫁孙策。正史作"大桥"。与妹小乔并称"江东二乔"。',
  desc='Da Qiao, the elder of the two famed Qiao beauties of Jiangdong, a graceful young woman with a soft oval face, gentle downcast eyes and a serene elegant air; long black hair in a looped Han chignon with jade combs and a red silk flower; a flowing peach-pink and white layered Han robe with red borders; holding a folded silk handkerchief; tender demure expression')
a('小乔', 'f', '正史·演义', '吴', ('search', '扬州', 194), 230, 45, 22, 70, 80, 80, 1, 0, 0, '水', look='f-sword',
  bio='桥公次女，嫁周瑜，与姐大乔并称"江东二乔"。苏轼词"遥想公瑾当年，小乔初嫁了"。',
  desc='Xiao Qiao, the younger Qiao beauty and wife of Zhou Yu, a lively charming young woman with a heart-shaped face, sparkling playful eyes and a bright smile; black hair in twin looped buns with gold pins and ribbon tails; a light jade-green and white Han robe with flowing sleeves; holding a small guqin plectrum and a plum blossom sprig; cheerful affectionate expression')
a('甄宓', 'f', '正史·演义', '魏', ('search', '冀州', 194), 221, 45, 18, 78, 70, 85, 2, 0, 0, '平', look='f-sword',
  bio='中山无极人，先为袁熙之妻，邺城破后嫁曹丕，生魏明帝曹睿，追谥文昭皇后。民间多以曹植《洛神赋》附会于她。',
  desc='Zhen Mi (Lady Zhen), the celebrated beauty of Ye whom legend links to the Nymph of the Luo River, a refined young woman of noble bearing, a perfect oval face, luminous sad eyes and red lips; black hair in a tall elegant Han chignon with a gold buyao hairpin and pearl strings; a flowing violet and ivory layered silk robe with long trailing sleeves and floating ribbons; holding a jade flute; wistful poetic expression')
a('蔡琰', 'f', '正史·演义', '汉', ('search', '西安阳', 196), 249, 40, 12, 88, 75, 88, 2, 0, 0, '平', look='f-sword',
  bio='字文姬，蔡邕之女，博学有才辩，妙于音律。兴平中没于南匈奴十二年，曹操以金璧赎回，作《悲愤诗》，相传作《胡笳十八拍》，凭记忆默写亡父藏书四百余篇。',
  desc='Cai Yan (Cai Wenji), the poet-musician ransomed from the Xiongnu, a cultured young woman with a delicate thoughtful face and sorrowful deep eyes; black hair in a simple Han chignon with a plain silver pin, a few loose strands; a cream and pale blue layered Han robe under a Xiongnu-style fur-trimmed cloak; holding a hujia reed pipe and a scroll of poetry; poignant pensive expression')
a('祝融', 'f', '演义', '蛮', ('search', '云南', 196), 240, 85, 84, 40, 70, 55, 3, 9, 2, '山', look='f-blade',
  bio='演义第90回人物，孟获之妻，自称火神祝融氏之后，善使飞刀，骑卷毛赤兔马，曾擒蜀将张嶷、马忠。',
  desc='Lady Zhurong, Nanman queen and descendant of the fire god, a fierce beautiful warrior woman with sun-bronzed skin, bold flashing eyes and a proud smile; thick black hair braided with red feathers, bronze ornaments and a flame-shaped gold headpiece; a red-and-gold tribal armour of bronze discs over a leopard-skin wrap, bronze armlets; holding a long curved glaive with throwing knives in her belt; Nanman tribal costume of the far southwest, fully clothed')
a('王异', 'f', '正史', '魏', ('search', '安定', 196), 240, 70, 66, 76, 85, 80, 2, 2, 0, '山', look='f-sword',
  bio='天水赵昂之妻，见《三国志·杨阜传》注引《列女传》。马超围冀城时随夫守城，散尽首饰犒军；后与杨阜等设计讨伐马超，前后献奇计九条。',
  desc='Wang Yi, the resolute heroine of Ji city who fought Ma Chao, a determined young woman with a strong striking face, keen narrowed eyes and firm lips; black hair in a tight high Han topknot with a plain bronze pin; a dark brown and slate-grey Han robe with a light leather cuirass over it, a dark cloak; a straight sword in hand, standing on a city wall; cool calculating expression')
a('关银屏', 'f', '传说', '蜀', ('join', '刘备', 202), 250, 80, 80, 60, 95, 75, 2, 9, 2, '山', look='f-blade',
  bio='民间传说中关羽之女，称"关三小姐"。正史仅载孙权为子求娶关羽之女被拒。传说随诸葛亮南征，嫁李恢之子李遗，云南澄江有"关三小姐墓"。',
  desc='Guan Yinping, Guan Yu\'s valiant daughter of folk legend, a tall proud young woman with her father\'s narrow phoenix eyes in a fair face, a dignified fierce look; long black hair in a high ponytail tied with a green silk band; a green robe under a fitted dark green-and-gold lamellar cuirass, green cape; holding a long-hafted crescent glaive (a smaller version of the Green Dragon blade) upright')
a('鲍三娘', 'f', '戏曲·传说', '蜀', ('search', '荆州', 200), 245, 82, 80, 50, 85, 65, 2, 16, 2, '山', look='f-spear',
  bio='明代说唱词话《花关索传》中人物，鲍家庄鲍员外之女，武艺高强，比武败于关索后嫁之，随夫镇守葭萌关。四川剑阁有"鲍三娘墓"。',
  desc='Lady Bao of the Bao family manor, a Shu woman general and the wife of Guan Suo, a woman in her twenties with a frank cheerful face and bright eyes; black hair in a high Han topknot tied with a red ribbon; red-and-black lamellar armour over a long crimson robe; a long spear with a red tassel standing upright beside her; warm confident smile')
a('张星彩', 'f', '正史·传说', '蜀', ('join', '刘备', 206), 237, 75, 72, 66, 95, 82, 2, 18, 2, '山', look='f-spear',
  bio='张飞长女，蜀汉后主刘禅的敬哀皇后（正史无名，"星彩"为后世游戏所起）。其妹继为张皇后。',
  desc='Zhang Xingcai, Zhang Fei\'s daughter and later Empress of Shu, a sturdy dignified young woman with large round expressive eyes like her father\'s, a resolute honest face; black hair in a neat high chignon with a modest gold hairpin; a dark green robe under a fitted iron-and-green lamellar cuirass, a short cape; holding a long spear and a small round shield; steadfast earnest look')
a('步练师', 'f', '正史', '吴', ('search', '扬州', 196), 238, 45, 15, 72, 88, 90, 1, 0, 0, '水', look='f-sword',
  bio='临淮淮阴人，孙权宠妃，性不妒忌，多所推进，孙权欲立为后而群臣不从，死后追赠皇后。',
  desc='Bu Lianshi, Sun Quan\'s gentle beloved consort, a graceful young woman with a kind oval face, warm generous eyes and a soft smile; black hair in a smooth Han chignon with gold and coral pins; a layered amber and soft red silk Han robe with long sleeves; holding a lotus flower; serene benevolent expression')
a('卞夫人', 'f', '正史·演义', '魏', ('join', '曹操', 189), 230, 50, 20, 78, 95, 90, 2, 0, 0, '平', look='f-sword',
  bio='琅琊开阳人，出身倡家，曹操正妻，曹丕、曹彰、曹植之母，为人俭约识大体，魏国武宣皇后。',
  desc='Lady Bian, Cao Cao\'s wise and frugal empress, a dignified mature woman in her thirties with a composed handsome face and calm discerning eyes; black hair in a tall formal Han chignon with a simple gold phoenix-free hairpin; a plain but elegant dark violet and black silk Han robe with modest borders; hands folded; serene authoritative expression')
a('王元姬', 'f', '正史', '晋', ('join', '曹操', 207), 268, 55, 40, 82, 80, 85, 2, 1, 0, '平', look='f-sword',
  bio='东海郯人，王朗孙女、王肃之女，司马昭之妻，晋武帝司马炎之母，曾预言钟会必反，晋文明皇后。',
  desc='Wang Yuanji, the perceptive wife of Sima Zhao and mother of the Jin founder, a poised intelligent young woman with a clear-featured face and penetrating eyes; black hair in an elegant Han chignon with silver pins; a deep navy and black layered silk robe with silver cloud borders; holding a closed folding scroll and a slim dagger at her sash; cool confident half-smile')
a('张春华', 'f', '正史', '魏', ('join', '曹操', 196), 247, 60, 45, 80, 75, 60, 2, 0, 0, '平', look='f-sword',
  bio='河内平皋人，司马懿正妻，司马师、司马昭之母。《晋书》载司马懿装病拒曹操征辟时，她亲手杀死撞破实情的婢女。',
  desc='Zhang Chunhua, Sima Yi\'s formidable wife, a striking mature woman with sharp elegant features, cool narrowed eyes and a thin red-lipped smile; black hair in a tall severe Han chignon with dark jade pins; a deep purple and black layered robe; holding a small folded fan, a hidden dagger at her sash; icy determined expression')
a('辛宪英', 'f', '正史', '魏', ('search', '豫州', 200), 269, 50, 25, 88, 80, 86, 2, 0, 0, '平', look='f-sword',
  bio='辛毗之女，聪明有才鉴，曾预言曹丕、曹爽、钟会之事皆验，劝弟辛敞"仁义而行"，以智识闻名。',
  desc='Xin Xianying, the wise lady famous for her foresight, an elegant thoughtful woman with a calm refined face and clear perceptive eyes; black hair in a modest Han chignon with a simple jade pin; a pale lavender and grey layered robe; holding a bamboo-slip book; calm insightful expression')
a('糜夫人', 'f', '正史·演义', '蜀', ('search', '徐州', 192), 208, 40, 15, 62, 95, 85, 1, 0, 0, '平', look='f-sword',
  bio='东海朐县人，糜竺之妹，嫁刘备。演义中长坂坡负伤，将阿斗托付赵云后投井而死。',
  desc='Lady Mi, Mi Zhu\'s sister and Liu Bei\'s devoted wife, a gentle self-sacrificing young woman with a soft kind face and moist sorrowful eyes; black hair in a simple Han chignon with a plain gold pin; a pale green and cream Han robe; holding a small swaddled baby close; tender brave expression')
a('甘夫人', 'f', '正史·演义', '蜀', ('join', '刘备', 190), 209, 40, 15, 66, 95, 88, 1, 0, 0, '平', look='f-sword',
  bio='沛人，刘备之妾，刘禅生母，主内事。相传肌肤白皙如玉，号"神智妇人"，死后追谥昭烈皇后。',
  desc='Lady Gan, Liu Bei\'s gentle consort and mother of Liu Shan, a fair-skinned graceful young woman with a luminous jade-like complexion, gentle kind eyes and a soft smile; black hair in a smooth low Han chignon with a jade comb; a simple jade-green and white Han robe; holding a white jade figurine; serene warm expression')
a('吴国太', 'f', '正史·演义', '吴', ('join', '孙策', 189), 207, 40, 10, 74, 99, 92, 2, 0, 0, '水', look='f-sword',
  bio='孙坚之妻，孙策、孙权之母（正史称吴夫人）。助孙权治国，临终托孤张昭、周瑜。演义中甘露寺相婿。',
  desc='Lady Wu (Wu Guotai), the venerable matriarch of the Sun family, a dignified older woman in her fifties with a strong kind face, wise eyes and greying hair in a formal Han chignon with gold pins; a rich red and dark gold layered silk robe; holding a carved wooden walking staff; commanding benevolent expression')
a('董白', 'f', '正史', '群', ('initial', '长安'), 192, 50, 30, 40, 99, 20, 1, 1, 0, '平', 300, look='f-sword',
  bio='董卓孙女，未及笄便被封为渭阳君，在郿坞城东筑坛受封，事见《献帝纪》。董卓被诛后全族被杀。',
  desc='Dong Bai, Dong Zhuo\'s pampered teenage granddaughter, a haughty pretty girl of about fifteen with a pouting round face and imperious eyes; black hair in elaborate twin looped buns crowded with gold ornaments and pearls; an extravagant black-and-gold silk robe embroidered with gold; holding a gold seal of nobility; spoiled arrogant smile')
a('吕玲绮', 'f', '传说', '群', ('search', '徐州', 196), 240, 88, 86, 40, 70, 55, 2, 18, 2, '平', look='f-spear',
  bio='吕布之女，正史载吕布曾欲将其许婚袁术之子，下邳被围时以绵缠身负女突围未果；"玲绮"之名出自后世游戏创作。',
  desc='Lu Lingqi, Lu Bu\'s warrior daughter, a tall fierce young woman with her father\'s wild proud eyes in a striking face; long black hair in a high ponytail crowned by a small gold headpiece with two long pheasant tail feathers; a red-and-black fitted lamellar cuirass over a crimson robe; holding a long halberd with a crescent side blade; intense defiant expression')
a('马云騄', 'f', '小说', '群', ('join', '马腾', 194), 240, 85, 82, 52, 92, 70, 2, 18, 2, '山', look='f-spear',
  bio='民国周大荒小说《反三国演义》中人物，马腾之女、马超之妹，武艺出众，嫁赵云，屡立战功。',
  desc='Ma Yunlu, Ma Chao\'s younger sister and a woman general of the western frontier, a woman in her twenties with a bright open face and lively eyes; long black hair in a high braid tied with a white ribbon; silver-white lamellar armour with lion-head shoulder guards over a long teal robe, a white fur-trimmed cape; holding a long silver spear upright; calm confident smile')
a('花鬘', 'f', '戏曲', '蛮', ('search', '永昌', 200), 250, 80, 76, 46, 70, 60, 2, 9, 2, '山', look='f-blade',
  bio='清代京剧《龙凤巾》中人物，孟获与祝融夫人之女，诸葛亮南征时与关索交战而相爱，后在诸葛亮主持下成婚。',
  desc='Hua Man, the Nanman princess daughter of Meng Huo and Zhurong, a vivacious young warrior woman with tanned skin, large lively eyes and a playful smile; black hair in braids with flower garlands and feathers; colourful tribal costume of red, gold and turquoise with bronze ornaments and a woven sash; holding a short curved glaive; Nanman tribal costume, fully clothed')
a('郭女王', 'f', '正史', '魏', ('search', '冀州', 196), 235, 45, 18, 82, 85, 72, 2, 0, 0, '平', look='f-sword',
  bio='安平广宗人，父永奇之曰"此乃吾女中王也"，遂字女王。有智数，多所献纳，助曹丕立为太子，魏文德皇后。',
  desc='Guo Nüwang, Cao Pi\'s clever empress, a regal intelligent woman with sharp elegant features, confident shrewd eyes and a composed smile; black hair in a tall formal Han chignon with gold hairpins; a rich violet and gold layered silk robe; holding a folded memorial scroll; poised calculating expression')

assert len(R) == 100, len(R)
assert len({r['name'] for r in R}) == 100
