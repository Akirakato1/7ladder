import { useId, useState, type KeyboardEvent } from 'react'
import { BookOpen, CircleCheck, KeyRound, LockKeyhole, ShieldCheck, VenetianMask } from 'lucide-react'
import { t } from './i18n'

export function Guide({ modesFirst }: { modesFirst: boolean }) {
  const id = useId()
  const [active, setActive] = useState(modesFirst ? 2 : 0)
  const tabs = [
    t('Setup', '準備', '准备'),
    t('Basic rules', '基本ルール', '基本规则'),
    t('Honest / Bluff', '正直とブラフ', '诚实与唬牌'),
  ]
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const last = tabs.length - 1
    let next: number
    switch (event.key) {
      case 'Home': next = 0; break
      case 'End': next = last; break
      case 'ArrowLeft': next = active ? active - 1 : last; break
      case 'ArrowRight': next = active === last ? 0 : active + 1; break
      default: return
    }
    event.preventDefault()
    setActive(next)
    document.getElementById(id + '-tab-' + next)?.focus()
  }
  return <div className="help">
    <div role="tablist" aria-label={t('How to play', '遊び方', '玩法说明')} onKeyDown={navigate}>
      {tabs.map((label, i) => <button key={i} type="button" role="tab" id={id + '-tab-' + i}
        aria-selected={active === i} aria-controls={id + '-panel-' + i}
        tabIndex={active === i ? 0 : -1} onClick={() => setActive(i)}>{label}</button>)}
    </div>
    {[Setup, Basics, Modes].map((Panel, i) => <div key={i} role="tabpanel" id={id + '-panel-' + i}
      tabIndex={0} aria-labelledby={id + '-tab-' + i} hidden={active !== i}>
      {active === i && <Panel/>}
    </div>)}
  </div>
}

function Setup() {
  return <>
    <h3>{t('Gather 3–6 players', '3〜6人で遊ぶ', '邀请 3 至 6 位玩家')}</h3>
    <p>{t(
      'Create a room on a TV or laptop. Join on your own device by QR or room code, pick an avatar and tap Ready. In an open lobby the host locks the seats. When everyone is ready, the five-second countdown begins.',
      'テレビやパソコンでルームを作ります。各自の端末でQRコードかルームコードから参加し、アバターを選んで「準備完了」をタップ。人数自由の場合はホストが参加を締め切ります。全員の準備ができると5秒後に始まります。',
      '在电视或电脑上创建房间。用自己的设备扫码或输入房间码，选好头像后点“准备好了”。开放房间需由房主锁定座位。全员准备好后，开始 5 秒倒计时。'
    )}</p>
    <h3>{t('Your hand and the board', '手札と場の見方', '手牌与牌桌')}</h3>
    <p>{t(
      'Hold your phone sideways for your private hand. Playing remotely? Tap Show board or open the board link from the room menu on a second screen. Return in the same browser to recover your hand.',
      'スマホを横に持つと自分の手札が見えます。離れて遊ぶときは「場を見る」をタップするか、ルームメニューから場のリンクをコピーして別の画面で開きます。同じブラウザで戻れば手札を復元できます。',
      '横握手机查看自己的手牌。远程游玩时，点“查看牌桌”，或在房间菜单中复制牌桌链接，在另一台设备上打开。用同一浏览器返回即可找回手牌。'
    )}</p>
    <h3>{t('Deal and Auto 7s', '配り方と「7を自動」', '发牌与自动出 7')}</h3>
    <p>{t(
      'The first person to join gets the first card and takes the first turn. All 52 cards and one joker are dealt. The four sevens go down automatically unless the host turns off Auto 7s. Then everyone must play their own sevens before turns begin.',
      '最初に参加した人から、ジョーカーを含む53枚を配り、その人が先手です。初期設定では7が自動で場に出ます。オフの場合は各自で7を出してください。4枚そろうと手番が始まります。',
      '从最先加入的玩家开始，发完 52 张牌和一张王牌，由该玩家先出。默认自动摆出四张 7。若房主关闭自动出 7，每人需先打出手中的 7，四张到齐才能开始轮流出牌。'
    )}</p>
    <p>{t(
      'The host chooses the mode and Auto 7s for everyone at room creation, in the lobby or between rounds.',
      'ホストは作成時、ロビー、各局の結果画面で全員のモードと「7を自動」を設定できます。',
      '房主可在创建房间时、大厅中或每局结算时为所有人设置模式和自动出 7。'
    )}</p>
    <a className="copy" href="/deck" rel="noreferrer" target="_blank">
      <BookOpen/>{t('View all 53 cards', '全53枚のカードを見る', '查看全部 53 张牌')}
    </a>
  </>
}

function Basics() {
  return <>
    <h3>{t('Build out from each 7', '7からつなげる', '从 7 开始接牌')}</h3>
    <p>{t(
      'Take turns clockwise. Add one card of the same suit to either end of a run, down to A or up to K. For example, 6♠ and 8♠ connect to 7♠.',
      '時計回りに、同じマークの列の端に数字が続くカードを1枚出します。7♠には6♠か8♠がつながります。下はA、上はKまでです。',
      '按顺时针轮流出牌。在一列的任一端接一张花色相同、点数相邻的牌，往下接到 A，往上接到 K。例如 7♠ 可以接 6♠ 或 8♠。'
    )}</p>
    <p>{t(
      'Flick up to play, or tap once to select and again to play. Tap outside to cancel. Drag sideways to rearrange or tap Sort to group by suit.',
      '上にフリックするか、1回タップで選び、もう1回タップして出します。外をタップすると選択解除。横にドラッグして並べ替え、「整理」でマーク順にそろえます。',
      '向上轻扫出牌，或点一下选中，再点一下打出。点空白处取消。左右拖动可调整顺序，点“排序”可按花色整理。'
    )}</p>
    <h3>{t('Joker and bomb', 'ジョーカーと爆弾', '王牌与炸弹')}</h3>
    <p>{t(
      'Select the joker and a card two ranks beyond an open end. Tap either again to play both. From 7♠, joker + 5♠ fills the 6♠ slot. The real 6♠ becomes a bomb. It can only leave your hand as a gift.',
      'ジョーカーと、列の端から1つ飛ばした同じマークのカードを選び、どちらかをもう一度タップして2枚一緒に出します。7♠にジョーカーと5♠をつなぐと、本物の6♠は「爆弾」に。誰かに渡すまで手札に残ります。',
      '选中王牌和一张与列末端相差 2 点的同花色牌，再点其中一张，同时打出两张。在 7♠ 旁打出王牌和 5♠，王牌就占了 6♠ 的位置。真正的 6♠ 变成炸弹，只能送给别人。'
    )}</p>
    <h3>{t('Ask for a card', 'カードをもらう', '要牌')}</h3>
    <p>{t(
      'If you can’t play, tap Ask for card. The next player still in the round chooses one card to give you privately. They take the next turn unless they just went out.',
      '出せないときは「カードをもらう」をタップ。まだ上がっていない次の人が1枚選んで渡し、その人の番になります。カードが見えるのは2人だけです。上がった人は飛ばします。',
      '无牌可出时点“要牌”。下一位还有手牌的玩家选一张牌私下给你，然后轮到对方出牌。若对方已出完，就跳过对方。'
    )}</p>
    <h3>{t('Going out · 上がり', '上がりと得点', '出完手牌与计分')}</h3>
    <p>{t(
      'Empty your hand first to win the round. Play continues until one player remains. Earn one point for each player you beat.',
      '最初に手札がなくなった人が1位です。残り1人まで続け、自分より下の順位の人数分の点を獲得します。',
      '最先出完手牌的人赢得本局。继续打到只剩一人还有手牌。每有一人排在你后面，你就得 1 分。'
    )}</p>
    <h3>{t('Vote to play again', '次の局への投票', '投票再来一局')}</h3>
    <p>{t(
      'Once everyone votes, a five-second countdown starts. Changing a vote or setting restarts it. If at least three vote yes, they play again. Otherwise the highest total score wins.',
      '全員が投票すると5秒のカウントダウンが始まり、投票や設定を変えると5秒に戻ります。「はい」が3人以上ならその人たちで続行し、2人以下なら合計点の最高得点者が優勝です。',
      '全员投票后开始 5 秒倒计时，改票或更改设置会重新计时。至少 3 人同意时，由同意的玩家继续下一局，否则总分最高的玩家获胜。'
    )}</p>
    <p>{t(
      'Seats shuffle each rematch. With three players the order reverses. With four or more everyone moves. The last winner starts. If they sit out, the next returning player clockwise from their old seat starts.',
      '次の局は席替えです。3人なら順番が逆になり、4人以上なら全員が移動します。前の局の1位が先手です。その人が抜けた場合は前の席順で時計回りに次の参加者から始めます。',
      '每局重新换座。3 人时顺序反转，4 人以上时所有人换座。上一局的赢家先出牌。若赢家退出，按原座次由顺时针方向下一位继续参加的玩家先出。'
    )}</p>
  </>
}

function Modes() {
  return <>
    <div className="mode-comparison">
      <section>
        <h3><ShieldCheck/>{t('Honest', '正直', '诚实')}</h3>
        <p>{t(
          'If you have a legal move, play it. You can ask for a card only when you can’t play.',
          '出せるときは必ず出します。出せるカードがないときだけ、1枚もらえます。',
          '有牌可出时必须出牌。只有无牌可出时才能要牌。'
        )}</p>
      </section>
      <section>
        <h3><VenetianMask/>{t('Bluff', 'ブラフ', '唬牌')}</h3>
        <p>{t(
          'You may ask even when you can play. That’s a bluff. You can’t bluff on two of your turns in a row.',
          '出せるのに1枚もらうとブラフです。自分の番に2回続けてブラフはできません。',
          '有牌可出时要牌就算唬牌。不能连续两个自己的回合都唬牌。'
        )}</p>
      </section>
    </div>
    <h3>{t('In both modes', 'どちらのモードでも', '两种模式的共同规则')}</h3>
    <ul className="shared-rules">
      <li><KeyRound/><p>{t(
        'No legal move? Always ask, even after a bluff. A joker pair counts as a move. Giving a card doesn’t use your turn.',
        '出せないときはブラフの次の番でも必ずもらいます。ジョーカーと2枚で出せる場合も「出せる」とみなします。人に渡すだけでは自分の番に数えません。',
        '无牌可出时必须要牌，即使上回合唬过牌也一样。王牌组合也算有牌可出。给别人牌不占自己的回合。'
      )}</p></li>
      <li><LockKeyhole/><p>{t(
        'If only one card in your hand can be played on its own, keep it and give another. Joker pairs don’t count here. You can give the same card again if you get it back.',
        '単独で出せるカードが1枚だけなら、それを残して別のカードを渡します。ジョーカーとの組み合わせは数えません。戻ってきたカードは何度でも渡せます。',
        '若只有一张牌能单独打出，必须保留它，给出其他牌。王牌组合不算单张。拿回之前送出的牌后，可以再次送出。'
      )}</p></li>
      <li><CircleCheck/><p>{t(
        'You can always give your last card, even a bomb or a playable card. That counts as going out.',
        '最後の1枚は爆弾でも出せるカードでも必ず渡せます。渡して手札がなくなれば上がりです。',
        '最后一张牌随时都能给出，即使是炸弹或能单独打出的牌。送出最后一张也算出完。'
      )}</p></li>
    </ul>
  </>
}
