// 통합 경고 + 레벨 봇 (Discord.js v14)
const {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  REST,
  Routes,
  PermissionsBitField,
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  InteractionType,
} = require('discord.js');
const { QuickDB } = require('quick.db');
const db = new QuickDB();
const fs = require('fs');
const path = require('path');

// ----------------------
// ⚙️ 환경 설정 (여기만 교체하세요)
// ----------------------
const TOKEN = 'MTQyODAwNzE3NzkzMDQxMjA4NA.GCcsvL.4BT4SsOhPE8j7DwhrzqDOEOh_U51GFjFn0L158';
const CLIENT_ID = '1428007177930412084';
const GUILD_ID = '1384873553874255872';
const ALERT_CHANNEL_ID = '1428349860876259348';

// 상위 3명 역할 ID (없다면 빈 문자열로 두세요)
const roles = {
  1: '1384875421039853608',
  2: '1384875421039853608',
  3: '1384875421039853608',
};

// ----------------------
// 클라이언트
// ----------------------
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

// ----------------------
// XP 데이터 파일 (로컬 JSON)
// ----------------------
const dataPath = path.join(__dirname, 'xpData.json');
let xpData = {};
if (fs.existsSync(dataPath)) {
  try { xpData = JSON.parse(fs.readFileSync(dataPath, 'utf8')); } catch (e) { xpData = {}; }
} else {
  fs.writeFileSync(dataPath, JSON.stringify({}));
}
function saveXP() {
  fs.writeFileSync(dataPath, JSON.stringify(xpData, null, 2));
}

// ----------------------
// Slash 명령어 정의
// ----------------------
const commands = [
  new SlashCommandBuilder()
    .setName('경고')
    .setDescription('유저에게 경고를 부여합니다.')
    .addUserOption(opt => opt.setName('대상').setDescription('경고를 부여할 유저').setRequired(true))
    .addIntegerOption(opt => opt.setName('횟수').setDescription('부여할 경고 횟수 (기본 1회)').setRequired(false))
    .addStringOption(opt => opt.setName('사유').setDescription('경고 사유').setRequired(false)),

  new SlashCommandBuilder()
    .setName('경고회수')
    .setDescription('유저의 경고를 1회 회수합니다.')
    .addUserOption(opt => opt.setName('대상').setDescription('회수할 유저').setRequired(true)),

  new SlashCommandBuilder()
    .setName('경고초기화')
    .setDescription('유저의 모든 경고를 초기화합니다.')
    .addUserOption(opt => opt.setName('대상').setDescription('초기화할 유저').setRequired(true)),

  new SlashCommandBuilder()
    .setName('경고확인')
    .setDescription('유저의 경고 현황을 확인합니다.')
    .addUserOption(opt => opt.setName('대상').setDescription('확인할 유저').setRequired(false)),

  new SlashCommandBuilder().setName('레벨').setDescription('자신의 현재 레벨을 확인합니다.'),
  new SlashCommandBuilder().setName('랭킹보드').setDescription('서버 상위 10명 레벨 랭킹을 확인합니다.'),
].map(cmd => cmd.toJSON());

// ----------------------
// 명령어 등록 (길드용)
// ----------------------
const rest = new REST({ version: '10' }).setToken(TOKEN);
(async () => {
  try {
    console.log('⌛ 명령어 등록 중...');
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
    console.log('✅ 명령어 등록 완료!');
  } catch (err) {
    console.error('명령어 등록 실패:', err);
  }
})();

// ----------------------
// 봇 준비 완료
// ----------------------
client.once('ready', () => {
  console.log(`${client.user.tag} 로그인 완료 ✅`);
  startAutoRankingUpdate();
});

// ----------------------
// 메시지 감지 -> XP 시스템
// ----------------------
client.on('messageCreate', async message => {
  if (message.author.bot) return;
  const userId = message.author.id;
  if (!xpData[userId]) xpData[userId] = { xp: 0, level: 1 };

  const gainedXP = Math.floor(Math.random() * 10) + 5; // 5~14
  xpData[userId].xp += gainedXP;

  const neededXP = xpData[userId].level * 100;
  if (xpData[userId].xp >= neededXP) {
    xpData[userId].level++;
    xpData[userId].xp -= neededXP;

    const alertChannel = await client.channels.fetch(ALERT_CHANNEL_ID).catch(() => null);
    if (alertChannel) {
      const embed = new EmbedBuilder()
        .setColor('#00BFFF')
        .setTitle('🎉 레벨 업!')
        .setDescription(`<@${userId}> 님이 **레벨 ${xpData[userId].level}** 달성했습니다! 👏`)
        .setTimestamp();
      alertChannel.send({ embeds: [embed] }).catch(() => {});
    }
  }

  saveXP();
});

// ----------------------
// 상호작용 처리 (Slash 명령어)
// ----------------------
client.on('interactionCreate', async interaction => {
  if (interaction.type !== InteractionType.ApplicationCommand) return;
  const { commandName } = interaction;
  const member = interaction.member;
  const hasModPerm = member.permissions.has(PermissionsBitField.Flags.ModerateMembers);
  const hasAdmin = member.permissions.has(PermissionsBitField.Flags.Administrator);
  const SKY = '#00BFFF';

  // --------------------
  // /경고 (한 유저에게 여러 횟수 부여)
  // --------------------
  if (commandName === '경고') {
    if (!hasModPerm) return interaction.reply({ content: '❌ 권한이 없습니다. (Moderate Members 필요)', ephemeral: true });

    const target = interaction.options.getUser('대상');
    const count = interaction.options.getInteger('횟수') || 1;
    const reason = interaction.options.getString('사유') || '사유 없음';

    const guildMember = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (!guildMember) return interaction.reply({ content: '⚠️ 해당 유저를 찾을 수 없습니다.', ephemeral: true });

    // 업데이트 전/후 경고 수
    let warnings = (await db.get(`warnings_${target.id}`)) || 0;
    const oldWarnings = warnings;
    warnings += count;
    await db.set(`warnings_${target.id}`, warnings);

    // durations: 누적 경고 수를 기준으로 적용 (초과하면 최대값 사용)
    const durations = {
      1: 3 * 24 * 60 * 60 * 1000,
      2: 5 * 24 * 60 * 60 * 1000,
      3: 8 * 24 * 60 * 60 * 1000,
      4: 15 * 24 * 60 * 60 * 1000,
      5: 20 * 24 * 60 * 60 * 1000,
    };
    // 만약 누적 경고가 범위 밖이라면 5회 기준으로 처리
    const appliedIndex = Math.min(warnings, 5);
    const duration = durations[appliedIndex];

    // 봇이 타임아웃 권한을 갖고 있는지 체크
    const botMember = await interaction.guild.members.fetch(client.user.id).catch(() => null);
    const botHasModerate = botMember ? botMember.permissions.has(PermissionsBitField.Flags.ModerateMembers) : false;

    let timeoutResult = '⚪ 타임아웃 없음';
    if (duration && botHasModerate) {
      try {
        // 역할 순서/권한 문제로 실패할 수 있으니 try/catch
        await guildMember.timeout(duration, `경고 ${warnings}회 누적 (${reason})`);
        timeoutResult = `⏱️ ${Math.floor(duration / (1000 * 60 * 60 * 24))}일 타임아웃 적용`;
      } catch (err) {
        timeoutResult = `⚠️ 타임아웃 실패: ${err.message}`;
        console.error('타임아웃 실패:', err);
      }
    } else if (duration && !botHasModerate) {
      timeoutResult = '⚠️ 타임아웃 권한(Moderate Members)이 없습니다.';
    }

    const embed = new EmbedBuilder()
      .setColor(SKY)
      .setTitle('⚠️ 경고 부여')
      .addFields(
        { name: '대상', value: `<@${target.id}>`, inline: true },
        { name: '부여된 경고 수', value: `${count}회`, inline: true },
        { name: '총 누적 경고', value: `${warnings}회 (이전 ${oldWarnings}회)`, inline: true },
        { name: '조치 결과', value: timeoutResult, inline: false },
        { name: '사유', value: reason, inline: false },
      )
      .setFooter({ text: `${interaction.user.username} 님이 경고를 부여했습니다.` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }

  // --------------------
  // /경고회수 (1회 회수)
  // --------------------
  if (commandName === '경고회수') {
    if (!hasModPerm) return interaction.reply({ content: '❌ 권한이 없습니다.', ephemeral: true });

    const target = interaction.options.getUser('대상');
    let warnings = (await db.get(`warnings_${target.id}`)) || 0;
    if (warnings <= 0) return interaction.reply({ content: '⚠️ 해당 유저는 경고가 없습니다.', ephemeral: true });

    warnings--;
    await db.set(`warnings_${target.id}`, warnings);

    const embed = new EmbedBuilder()
      .setColor(SKY)
      .setTitle('♻️ 경고 1회 회수됨')
      .addFields(
        { name: '대상', value: `<@${target.id}>`, inline: true },
        { name: '남은 경고', value: `${warnings}회`, inline: true }
      )
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }

  // --------------------
  // /경고초기화 (관리자 전용)
  // --------------------
  if (commandName === '경고초기화') {
    if (!hasAdmin) return interaction.reply({ content: '❌ 관리자만 사용 가능합니다.', ephemeral: true });
    const target = interaction.options.getUser('대상');
    await db.delete(`warnings_${target.id}`);

    const embed = new EmbedBuilder()
      .setColor(SKY)
      .setTitle('🧹 경고 초기화 완료')
      .addFields({ name: '대상', value: `<@${target.id}>` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }

  // --------------------
  // /경고확인
  // --------------------
  if (commandName === '경고확인') {
    const target = interaction.options.getUser('대상') || interaction.user;
    const warnings = (await db.get(`warnings_${target.id}`)) || 0;

    const embed = new EmbedBuilder()
      .setColor(SKY)
      .setTitle('📋 경고 현황')
      .addFields(
        { name: '대상', value: `<@${target.id}>`, inline: true },
        { name: '경고 횟수', value: `${warnings}회`, inline: true }
      )
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }

  // --------------------
  // /레벨
  // --------------------
  if (commandName === '레벨') {
    const userId = interaction.user.id;
    if (!xpData[userId]) xpData[userId] = { xp: 0, level: 1 };
    const user = xpData[userId];

    const sorted = Object.entries(xpData).sort((a, b) => b[1].level - a[1].level || b[1].xp - a[1].xp);
    const rank = sorted.findIndex(([id]) => id === userId) + 1 || '미정';

    const nextXP = user.level * 100;
    const embed = new EmbedBuilder()
      .setColor(SKY)
      .setTitle('📊 현재 레벨 정보')
      .addFields(
        { name: '닉네임', value: interaction.user.username, inline: true },
        { name: '레벨', value: `${user.level}`, inline: true },
        { name: '랭킹', value: `${rank}위`, inline: true },
        { name: '경험치', value: `${user.xp} / ${nextXP} XP`, inline: false }
      )
      .setFooter({ text: `${interaction.user.username} 님의 성장 현황` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }

  // --------------------
  // /랭킹보드
  // --------------------
  if (commandName === '랭킹보드') {
    const sorted = Object.entries(xpData)
      .sort((a, b) => b[1].level - a[1].level || b[1].xp - a[1].xp)
      .slice(0, 10);

    const description = sorted.length
      ? sorted.map(([id, d], i) => `**${i + 1}위** <@${id}> — 레벨 ${d.level} (${d.xp} XP)`).join('\n')
      : '데이터가 없습니다.';

    const embed = new EmbedBuilder()
      .setColor(SKY)
      .setTitle('🏆 서버 레벨 랭킹 TOP 10')
      .setDescription(description)
      .setFooter({ text: '5분마다 자동 업데이트됩니다.' })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }
});

// ----------------------
// 자동 랭킹 역할 업데이트 (5분마다)
// ----------------------
function startAutoRankingUpdate() {
  setInterval(async () => {
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      await guild.members.fetch();

      const sorted = Object.entries(xpData)
        .sort((a, b) => b[1].level - a[1].level || b[1].xp - a[1].xp)
        .slice(0, 3);

      // 모든 멤버에게서 1~3등 역할 제거
      for (const member of guild.members.cache.values()) {
        for (const roleId of Object.values(roles)) {
          if (roleId && member.roles.cache.has(roleId)) {
            await member.roles.remove(roleId).catch(() => {});
          }
        }
      }

      // 상위 3명에게 역할 부여
      for (let i = 0; i < sorted.length; i++) {
        const [id] = sorted[i];
        const member = await guild.members.fetch(id).catch(() => null);
        const roleId = roles[i + 1];
        if (member && roleId) await member.roles.add(roleId).catch(() => {});
      }

      console.log('🔁 자동 랭킹 업데이트 완료');
    } catch (err) {
      console.error('자동 랭킹 업데이트 오류:', err);
    }
  }, 1000 * 60 * 5);
}

// ----------------------
// 로그인
// ----------------------
client.login(TOKEN);
