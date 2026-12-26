import { useSyncExternalStore } from 'react'
import { JOKER } from '../shared/protocol'
import { cardName } from './table/cardFace'

export type Language = 'en' | 'ja' | 'zh'
const key = '7ladder:language'
let language: Language = 'en'
try {
  const saved = localStorage.getItem(key)
  if (saved === 'ja' || saved === 'zh') language = saved
} catch { /* Storage is optional for language selection. */ }

const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useLanguage() {
  return useSyncExternalStore(subscribe, () => language)
}

// The language belongs to this browser. Neither the room nor the socket
// changes when an existing player switches languages.
export function setLanguage(next: Language) {
  if (next === language) return
  language = next
  try { localStorage.setItem(key, next) } catch { /* Keep the choice for this page. */ }
  listeners.forEach(listener => listener())
}

export function t(en: string, ja: string, zh: string) {
  return language === 'ja' ? ja : language === 'zh' ? zh : en
}

const suits: Record<string, [string, string]> = {
  S: ['スペード', '黑桃'], H: ['ハート', '红桃'], C: ['クラブ', '梅花'], D: ['ダイヤ', '方块'],
}

export function cardLabel(id: string) {
  if (language === 'en') return cardName(id)
  if (id === JOKER) return t('Joker', 'ジョーカー', '王牌')
  const [ja, zh] = suits[id.slice(-1)]
  const rank = id.slice(0, -1)
  return language === 'ja' ? ja + 'の' + rank : zh + rank
}

// Only translate known server and network messages. Names and room codes
// remain untouched even when they happen to match a UI label.
const errors: Record<string, [string, string]> = {
  'Enter a four-letter room code. Codes never use I or O.': ['英字4文字のルームコードを入力してください。I と O は使いません。','请输入由 4 个英文字母组成的房间码，不含 I 和 O。'],
  'Choose a name for your seat.': ['プレイヤー名を入力してください。','请输入玩家昵称。'],
  'Choose a readable photo under 24 MB. Try JPEG or PNG.': ['写真を読み込めません。24 MB未満のJPEGかPNGをお試しください。','无法读取照片。请尝试小于 24 MB 的 JPEG 或 PNG 图片。'],
  'Allow site storage in this browser to keep your seat.': ['席を保存するにはブラウザでサイトデータの保存を許可してください。','请允许浏览器保存网站数据，以便保留你的座位。'],
  'The room is unavailable.': ['このルームは利用できません。','房间暂时不可用。'],
  'Couldn’t reach the room server. Check your connection and try again.': ['ルームに接続できません。通信環境を確認してもう一度お試しください。','无法连接到房间服务器，请检查网络后重试。'],
  'Reconnecting. Try again in a moment.': ['再接続中です。少し待ってからもう一度お試しください。','正在重新连接，请稍后重试。'],
  'Room not found or expired.': ['ルームが見つからないか、有効期限が切れています。','房间不存在或已过期。'],
  'Room not found.': ['ルームが見つかりません。','找不到房间。'],
  'Unable to reserve a room. Try again.': ['ルームを作成できませんでした。もう一度お試しください。','无法创建房间，请重试。'],
  'Choose an open room or 3 to 6 seats.': ['人数を自由にするか、3〜6人に設定してください。','请选择开放房间或设置 3 至 6 个座位。'],
  'This table is closed to new players.': ['このルームは現在参加を受け付けていません。','此房间已停止接受新玩家。'],
  'All seats are taken.': ['満席です。','座位已满。'],
  'Enter a name between 1 and 20 characters.': ['名前は1〜20文字で入力してください。','请输入 1 到 20 个字符的名字。'],
  'That name is taken. Pick another name.': ['その名前は使われています。別の名前を選んでください。','这个名字已被使用，请换一个。'],
  'Choose an avatar or a JPEG photo up to 160 × 160 pixels and 12 KB.': ['アバターか、160×160ピクセル、12 KB以下のJPEG画像を選んでください。','请选择一个头像或不超过 160×160 像素、12 KB 的 JPEG 图片。'],
  'Request too large.': ['送信するデータが大きすぎます。','发送的数据过大。'],
  'Seat unavailable.': ['この席は利用できません。','该座位不可用。'],
  'Only the host can do that.': ['この操作はホストのみ行えます。','只有房主可以这样操作。'],
  'Invalid room settings.': ['ルーム設定を確認してください。','请检查房间设置。'],
  'Settings are locked during play.': ['対局中は設定を変更できません。','本局进行中无法更改设置。'],
  'You cannot bluff twice in a row.': ['2回続けてブラフはできません。','不能连续两回合唬牌。'],
  'Return to the lobby first.': ['先にロビーに戻ってください。','请先返回大厅。'],
  'Choose a seat first.': ['先にプレイヤーとして参加してください。','请先以玩家身份加入。'],
  'The host has paused play.': ['ホストがゲームを一時停止しました。','房主已暂停游戏。'],
  'Only open rooms can be locked.': ['人数が自由なルームのみ締め切れます。','只能锁定开放房间。'],
  'Lock the lobby with 3 to 6 players.': ['3〜6人集まったら受け付けを締め切れます。','有 3 至 6 名玩家时才能锁定大厅。'],
  'Give another player host controls before leaving.': ['退出する前に他の人にホストを引き継いでください。','离开前请先将房主权限转交给其他玩家。'],
  'Choose a connected player.': ['接続中のプレイヤーを選んでください。','请选择一名在线玩家。'],
  'No active round.': ['対局中ではありません。','当前没有正在进行的牌局。'],
  'Check the latest turn.': ['現在の手番を確認してください。','请查看当前轮到谁出牌。'],
  'Vote after this round ends.': ['この局が終わってから投票してください。','请在本局结束后投票。'],
  'That card is not in your hand.': ['そのカードは手札にありません。','你手里没有这张牌。'],
  'Place a seven first.': ['まず7を出してください。','请先打出 7。'],
  'All four sevens are already on the table.': ['7はすでに4枚とも場に出ています。','四张 7 都已在牌桌上。'],
  'Choose one card or a joker pair.': ['カード1枚かジョーカーを含む2枚を選んでください。','请选择一张牌，或将王牌与另一张牌一起打出。'],
  'Choose one card to give.': ['渡すカードを1枚選んでください。','请选择一张要送出的牌。'],
  'You must keep your only playable single card.': ['単独で出せる唯一のカードは渡せません。','请保留唯一可以单独打出的牌。'],
  'Wait for all four sevens.': ['7が4枚そろうまでお待ちください。','请等四张 7 全部打出。'],
  'The turn has changed. Check the table.': ['手番が変わりました。場を確認してください。','出牌顺序已更新，请查看牌桌。'],
  'No one has asked you for a card.': ['カードを求められていません。','目前没人向你要牌。'],
  'Wait for the requested card.': ['カードが渡されるまでお待ちください。','请等对方给牌。'],
  'Wait for your turn.': ['自分の手番までお待ちください。','请等轮到你再出牌。'],
  'You have a connecting move.': ['まだ出せるカードがあります。','你还有可以接上的牌。'],
  'Connect to an open end in the same suit.': ['同じマークの列の端につながるカードを出してください。','请接在相同花色的任意一端。'],
  'Invalid request.': ['リクエストが無効です。','请求无效。'],
  'Invalid message.': ['データが無効です。','消息无效。'],
  'Unknown action.': ['その操作はできません。','无法执行该操作。'],
}

export function translateError(message: string) {
  const pair = errors[message]
  return Array.isArray(pair) ? t(message, ...pair) : message
}
