// Sample readers: about 15 clearly marked fake readers with months of activity, so a new
// account that follows them sees every feature (logs, streak and book milestones, goal banners,
// half-star reviews, rereads, quotes, moods and tags, lists, recs between readers, cheers).
//
// Every account made here has an email @demo.socialbook.invalid, profiles.is_demo = true and a
// bio that starts "Sample reader". Remove them all with scripts/delete-demo.ts.
// Real users are never touched, except the owner account named with --owner (follows both ways
// and a few cheers on the owner's own posts), and only when --owner is given.
//
// Writes go in small batches with short pauses (Supabase free tier). Readers that already have
// posts are skipped, so a re-run only adds what's missing.
//
// Run:  node --env-file=.env.local scripts/seed-readers.ts [--only kavya_turns_pages] [--owner shivam_test2]
import { createClient } from '@supabase/supabase-js'

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
})
const arg = (name: string) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : undefined
}
const ONLY = arg('--only')
const OWNER = arg('--owner')
const DOMAIN = 'demo.socialbook.invalid'

// ---------- small helpers ----------
let seed = 20261208
function rand(): number {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1))
const pickOne = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]
function shuffle<T>(xs: T[]): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const DAY = 86_400_000
const IST = 5.5 * 3_600_000
const NOW = Date.now()
/** The IST calendar date n days ago, as YYYY-MM-DD. */
const istDate = (n: number) => new Date(NOW + IST - n * DAY).toISOString().slice(0, 10)
/** A moment on an IST date, never in the future. */
function at(date: string, hour: number, minute = int(0, 59)): string {
  const t = Date.parse(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+05:30`)
  return new Date(Math.min(t, NOW - int(5, 90) * 60_000)).toISOString()
}
const daysAgo = (date: string) => Math.round((Date.parse(istDate(0)) - Date.parse(date)) / DAY)

async function insert<T extends object>(
  table: string,
  rows: T[],
  opts: { upsert?: boolean; onConflict?: string } = {},
) {
  for (let i = 0; i < rows.length; i += 40) {
    const chunk = rows.slice(i, i + 40)
    const q = opts.upsert
      ? db.from(table).upsert(chunk, { ignoreDuplicates: true, onConflict: opts.onConflict })
      : db.from(table).insert(chunk)
    const { error } = await q
    if (error) throw new Error(`${table}: ${error.message}`)
    await sleep(150)
  }
}

// ---------- the readers ----------
type Reader = {
  username: string
  name: string
  bio: string
  genres: string[]
  moods: string[]
  streak: number // current streak in days (0 = lapsed)
  lapsed?: [number, number] // for streak 0: an old run, from..to days ago
  endsToday?: boolean
  goal: number
  reads: number // books read in all
  reads2026: number
  booksMilestone?: boolean // the last book was finished yesterday, so the books milestone posts
  reading: string[]
  read: string[]
  want: string[]
  list?: { name: string; description: string }
}

const READERS: Reader[] = [
  {
    username: 'kavya_turns_pages',
    name: 'Kavya',
    bio: 'Sample reader. Dragons, fae courts and anything with a map at the front.',
    genres: ['Fantasy', 'Romance', 'Young adult'],
    moods: ['Adventurous', 'Emotional'],
    streak: 101,
    endsToday: true,
    goal: 40,
    reads: 50,
    reads2026: 42,
    booksMilestone: true,
    reading: ['Iron Flame'],
    read: [
      'Fourth Wing',
      'A Court of Thorns and Roses',
      'A Court of Mist and Fury',
      'The Cruel Prince',
      'Six of Crows',
      'Shadow and Bone',
      'The Song of Achilles',
      'Circe',
      'The Night Circus',
      'Throne of Glass',
      'The Hunger Games',
      'Red Queen',
      'The Priory of the Orange Tree',
    ],
    want: ['A Court of Wings and Ruin', 'Crooked Kingdom', 'The Wicked King', 'Babel'],
    list: { name: 'Fantasy for a long weekend', description: 'Big, swoony, impossible to put down.' },
  },
  {
    username: 'ananya_annotates',
    name: 'Ananya',
    bio: 'Sample reader. Pencil in hand, classics on the nightstand, poetry on Sundays.',
    genres: ['Classics', 'Literary fiction', 'Poetry'],
    moods: ['Literary', 'Reflective'],
    streak: 152,
    goal: 60,
    reads: 100,
    reads2026: 64,
    booksMilestone: true,
    reading: ['Middlemarch', 'Persuasion'],
    read: [
      'Pride and Prejudice',
      'Jane Eyre',
      'Wuthering Heights',
      'Little Women',
      'The Great Gatsby',
      'To Kill a Mockingbird',
      'Nineteen Eighty-Four',
      'Animal Farm',
      'The God of Small Things',
      'Norwegian Wood',
      'The Bell Jar',
      'Milk and Honey',
      'Beloved',
      'Never Let Me Go',
      'The Remains of the Day',
      'Anna Karenina',
      'Emma',
      'Great Expectations',
      'A Tale of Two Cities',
    ],
    want: ['A Suitable Boy', 'Mrs Dalloway', 'The Age of Innocence', 'Rebecca'],
    list: {
      name: 'Classics that are actually fun',
      description: 'For anyone scared off by school reading lists.',
    },
  },
  {
    username: 'rohan_reads_noir',
    name: 'Rohan',
    bio: 'Sample reader. If there is a body in chapter one, I am in.',
    genres: ['Thriller', 'Mystery', 'Horror'],
    moods: ['Fast-paced', 'Dark'],
    streak: 64,
    goal: 30,
    reads: 18,
    reads2026: 12,
    reading: ['The Silent Patient'],
    read: [
      'The Housemaid',
      'Gone Girl',
      'The Girl on the Train',
      'Murder on the Orient Express',
      'And Then There Were None',
      'The Da Vinci Code',
      'The Girl with the Dragon Tattoo',
      'Verity',
      'The Hound of the Baskervilles',
      'The Guest List',
      'One of Us Is Lying',
      'A Good Girl’s Guide to Murder',
    ],
    want: ['The Woman in the Window', 'Angels & Demons', 'Rebecca', 'Sharp Objects'],
    list: { name: 'Twists I did not see coming', description: 'No spoilers in the comments, please.' },
  },
  {
    username: 'vikram_nonfic',
    name: 'Vikram',
    bio: 'Sample reader. Nonfiction on the commute, notes app always open.',
    genres: ['Science', 'History', 'Business'],
    moods: ['Mind-bending', 'Reflective'],
    streak: 31,
    goal: 24,
    reads: 25,
    reads2026: 14,
    booksMilestone: true,
    reading: ['Thinking, Fast and Slow'],
    read: [
      'Sapiens',
      'Homo Deus',
      'Atomic Habits',
      'The Psychology of Money',
      'Deep Work',
      'Zero to One',
      'Rich Dad Poor Dad',
      'Ego is the Enemy',
      'Never Split the Difference',
      'A Brief History of Time',
      'The Selfish Gene',
      'Outliers',
      'Freakonomics',
      'Wings of Fire',
      'Shoe Dog',
    ],
    want: ['The Gene', 'Guns, Germs, and Steel', 'The Innovators'],
    list: { name: 'Nonfiction that reads like a novel', description: 'Facts, but make them gripping.' },
  },
  {
    username: 'ishaan_scifi',
    name: 'Ishaan',
    bio: 'Sample reader. Spaceships, time loops and very big ideas.',
    genres: ['Science fiction', 'Fantasy', 'Science'],
    moods: ['Mind-bending', 'Adventurous'],
    streak: 45,
    goal: 30,
    reads: 20,
    reads2026: 14,
    reading: ['Project Hail Mary'],
    read: [
      'Dune',
      'The Martian',
      'Foundation',
      'Ender’s Game',
      'Neuromancer',
      'The Hitchhiker’s Guide to the Galaxy',
      'Brave New World',
      'Fahrenheit 451',
      'The Left Hand of Darkness',
      'Snow Crash',
      'Ready Player One',
      'The Three-Body Problem',
      'Hyperion',
      'Dark Matter',
    ],
    want: ['Children of Time', 'Recursion', 'Do Androids Dream of Electric Sheep?'],
    list: {
      name: 'Start here for sci-fi',
      description: 'Gateway books for friends who say they do not like sci-fi.',
    },
  },
  {
    username: 'zoya_romance',
    name: 'Zoya',
    bio: 'Sample reader. Happily-ever-afters only. Banter is a love language.',
    genres: ['Romance', 'Literary fiction', 'Humor'],
    moods: ['Cozy', 'Funny'],
    streak: 11,
    goal: 36,
    reads: 16,
    reads2026: 13,
    reading: ['Book Lovers'],
    read: [
      'It Ends with Us',
      'It Starts with Us',
      'Icebreaker',
      'The Love Hypothesis',
      'Beach Read',
      'People We Meet on Vacation',
      'Red, White & Royal Blue',
      'The Seven Husbands of Evelyn Hugo',
      'Normal People',
      'Me Before You',
      'The Hating Game',
      'Twisted Love',
    ],
    want: ['Happy Place', 'The Kiss Quotient', 'Better Than the Movies'],
    list: { name: 'Comfort reads for bad days', description: 'Guaranteed smile by page fifty.' },
  },
  {
    username: 'dev_after_dark',
    name: 'Dev',
    bio: 'Sample reader. Reads horror with every light in the house on.',
    genres: ['Horror', 'Thriller', 'Classics'],
    moods: ['Dark', 'Fast-paced'],
    streak: 14,
    goal: 20,
    reads: 12,
    reads2026: 8,
    reading: ['Dracula'],
    read: [
      'Frankenstein; or, The Modern Prometheus',
      'The Shining',
      'It',
      'Pet Sematary',
      'Carrie',
      'The Haunting of Hill House',
      'Mexican Gothic',
      'Tender Is the Flesh',
      'Bird Box',
      'The Picture of Dorian Gray',
      'Coraline',
    ],
    want: ['House of Leaves', 'The Strange Case of Dr Jekyll and Mr Hyde'],
  },
  {
    username: 'sara_slow_reads',
    name: 'Sara',
    bio: 'Sample reader. One chapter, one cup of tea, one big thought.',
    genres: ['Self-help', 'Philosophy', 'Memoir'],
    moods: ['Hopeful', 'Reflective'],
    streak: 22,
    goal: 18,
    reads: 14,
    reads2026: 10,
    reading: ['The Courage to Be Disliked'],
    read: [
      'Atomic Habits',
      'Ikigai',
      'The Alchemist',
      'The Four Agreements',
      'Man’s Search for Meaning',
      'The Power of Now',
      'Meditations',
      'Educated',
      'Becoming',
      'When Breath Becomes Air',
      'Tuesdays with Morrie',
      'Walden',
    ],
    want: ['Think Like a Monk', 'The Mountain Is You'],
    list: { name: 'Books that changed how I think', description: 'Read slowly. Underline freely.' },
  },
  {
    username: 'aarav_panels',
    name: 'Aarav',
    bio: 'Sample reader. Graphic novels, funny books and the odd doorstopper.',
    genres: ['Graphic novels', 'Humor', 'Fantasy'],
    moods: ['Funny', 'Adventurous'],
    streak: 7,
    goal: 24,
    reads: 10,
    reads2026: 7,
    reading: ['Good Omens'],
    read: [
      'Maus',
      'Persepolis',
      'Watchmen',
      'Heartstopper',
      'Nimona',
      'V for Vendetta',
      'Alice’s Adventures in Wonderland',
      'The Hobbit',
    ],
    want: ['Saga', 'The Sandman'],
  },
  {
    username: 'neha_then_and_now',
    name: 'Neha',
    bio: 'Sample reader. Historical fiction, big family sagas, tissues nearby.',
    genres: ['Historical fiction', 'Literary fiction', 'History'],
    moods: ['Emotional', 'Hopeful'],
    streak: 61,
    goal: 20,
    reads: 25,
    reads2026: 22,
    booksMilestone: true,
    reading: ['Pachinko'],
    read: [
      'The Book Thief',
      'All the Light We Cannot See',
      'The Nightingale',
      'The Kite Runner',
      'A Thousand Splendid Suns',
      'The Pillars of the Earth',
      'Wolf Hall',
      'The Help',
      'Life of Pi',
      'The Tattooist of Auschwitz',
      'Lessons in Chemistry',
      'The Midnight Library',
      'Where the Crawdads Sing',
      'Memoirs of a Geisha',
    ],
    want: ['Gone with the Wind', 'The Covenant of Water'],
    list: {
      name: 'Books that wrecked me',
      description: 'In the best way. Read with snacks and someone to text.',
    },
  },
  {
    username: 'kabir_sets_sail',
    name: 'Kabir',
    bio: 'Sample reader. Old adventures, long voyages, chunky classics.',
    genres: ['Classics', 'Historical fiction', 'Fantasy'],
    moods: ['Adventurous', 'Literary'],
    streak: 33,
    goal: 24,
    reads: 22,
    reads2026: 11,
    reading: ['The Count of Monte Cristo'],
    read: [
      'Moby Dick',
      'Treasure Island',
      'Robinson Crusoe',
      'Gulliver’s Travels',
      'Adventures of Huckleberry Finn',
      'The Adventures of Tom Sawyer',
      'Oliver Twist',
      'Les Misérables',
      'Don Quixote',
      'The Odyssey',
      'Crime and Punishment',
      'Around the World in Eighty Days',
    ],
    want: ['War and Peace', 'The Brothers Karamazov'],
    list: { name: 'Classic adventures', description: 'Ships, islands and people making terrible decisions.' },
  },
  {
    username: 'tara_storytime',
    name: 'Tara',
    bio: 'Sample reader. Children’s books are for grown-ups too. Fight me.',
    genres: ['Young adult', 'Fantasy', 'Classics'],
    moods: ['Cozy', 'Hopeful'],
    streak: 10,
    endsToday: true,
    goal: 24,
    reads: 15,
    reads2026: 12,
    reading: ['The Secret Garden'],
    read: [
      'Anne of Green Gables',
      'Matilda',
      'Charlotte’s Web',
      'The Little Prince',
      'Wonder',
      'The Giver',
      'The Lightning Thief',
      'Little Women',
      'The Wonderful Wizard of Oz',
      'A Wrinkle in Time',
      'The Lion, the Witch and the Wardrobe',
    ],
    want: ['Harry Potter and the Philosopher’s Stone', 'Howl’s Moving Castle'],
  },
  {
    username: 'farhan_verses',
    name: 'Farhan',
    bio: 'Sample reader. Poems on the bus, philosophy when I can’t sleep.',
    genres: ['Poetry', 'Philosophy', 'Classics'],
    moods: ['Reflective', 'Literary'],
    streak: 5,
    goal: 15,
    reads: 9,
    reads2026: 6,
    reading: ['Leaves of Grass'],
    read: [
      'The Prophet',
      'Gitanjali',
      'Siddhartha',
      'The Stranger',
      'The Myth of Sisyphus',
      'Walden',
      'Letters to a Young Poet',
      'Meditations',
      'The Sun and Her Flowers',
    ],
    want: ['The Essential Rumi'],
  },
  {
    username: 'meghna_desi_shelf',
    name: 'Meghna',
    bio: 'Sample reader. Indian writers first, everything else after chai.',
    genres: ['Literary fiction', 'Historical fiction', 'Romance'],
    moods: ['Emotional', 'Cozy'],
    streak: 3,
    goal: 20,
    reads: 13,
    reads2026: 9,
    reading: ['A Fine Balance'],
    read: [
      'The God of Small Things',
      'The White Tiger',
      'Midnight’s Children',
      'The Palace of Illusions',
      'The Immortals of Meluha',
      'Train to Pakistan',
      'Malgudi Days',
      'The Inheritance of Loss',
      'Interpreter of Maladies',
      'The Namesake',
      'Five Point Someone',
      '2 States',
    ],
    want: ['Wise and Otherwise', 'The Covenant of Water'],
    list: {
      name: 'Indian books to start with',
      description: 'From village schoolrooms to big city heartbreak.',
    },
  },
  {
    username: 'omar_bookclub',
    name: 'Omar',
    bio: 'Sample reader. Runs a tiny book club. Reads whatever we argued about last.',
    genres: ['Literary fiction', 'Mystery', 'Science fiction'],
    moods: ['Literary', 'Emotional'],
    streak: 0,
    lapsed: [21, 60],
    goal: 24,
    reads: 30,
    reads2026: 18,
    reading: ['Tomorrow, and Tomorrow, and Tomorrow'],
    read: [
      'Where the Crawdads Sing',
      'The Midnight Library',
      'Lessons in Chemistry',
      'Klara and the Sun',
      'Educated',
      'The Silent Patient',
      'Verity',
      'Project Hail Mary',
      'Circe',
      'Remarkably Bright Creatures',
      'Demon Copperhead',
      'Yellowface',
      'Fourth Wing',
    ],
    want: ['The Covenant of Water', 'Intermezzo'],
  },
]

// Public-domain lines only (books published before 1929).
const QUOTES: Record<string, { text: string; page: number }[]> = {
  'Pride and Prejudice': [
    {
      text: 'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.',
      page: 1,
    },
  ],
  'Jane Eyre': [
    {
      text: 'I am no bird; and no net ensnares me: I am a free human being with an independent will.',
      page: 282,
    },
  ],
  'Wuthering Heights': [{ text: 'Whatever our souls are made of, his and mine are the same.', page: 80 }],
  Persuasion: [{ text: 'You pierce my soul. I am half agony, half hope.', page: 222 }],
  'Little Women': [{ text: 'I’m not afraid of storms, for I’m learning how to sail my ship.', page: 412 }],
  'A Tale of Two Cities': [{ text: 'It was the best of times, it was the worst of times.', page: 1 }],
  'Great Expectations': [
    { text: 'I have been bent and broken, but, I hope, into a better shape.', page: 480 },
  ],
  'Moby Dick': [{ text: 'Call me Ishmael.', page: 1 }],
  'The Picture of Dorian Gray': [
    { text: 'The only way to get rid of a temptation is to yield to it.', page: 21 },
  ],
  Dracula: [{ text: 'Listen to them, the children of the night. What music they make!', page: 24 }],
  'Frankenstein; or, The Modern Prometheus': [
    { text: 'Beware; for I am fearless, and therefore powerful.', page: 158 },
  ],
  Walden: [{ text: 'I went to the woods because I wished to live deliberately.', page: 90 }],
  'Anne of Green Gables': [
    { text: 'Isn’t it nice to think that tomorrow is a new day with no mistakes in it yet?', page: 213 },
  ],
  'The Secret Garden': [
    { text: 'If you look the right way, you can see that the whole world is a garden.', page: 254 },
  ],
  'Alice’s Adventures in Wonderland': [{ text: 'Curiouser and curiouser!', page: 13 }],
}

const REVIEWS = [
  'Slow first fifty pages, then I could not put it down.',
  'The ending stayed with me for days.',
  'Read it in two sittings. Zero regrets.',
  'Gorgeous writing, a little long in the middle.',
  'Characters I would happily follow into another book.',
  'Not for me, but I can see why people love it.',
  'My book club argued about this for two hours. Worth it.',
  'Comfort read. Tea, blanket, this.',
  'Underlined half of it. Need a second copy for lending.',
  'The twist got me, and I usually see them coming.',
  'Smart, warm and funny. Exactly what I needed this month.',
  'Took notes on every chapter. Rereading next year.',
  'Started slow, ended with me crying on the metro.',
  'Fine, but the hype set the bar too high.',
  'Pure page-turner. Short chapters are dangerous at midnight.',
]
const NOTES = [
  'Morning chai and twenty pages. Good start.',
  'Stayed up way too late again.',
  'Read on the metro, missed my stop.',
  'This chapter changed everything.',
  'Slow day, but the streak lives.',
  'Lunch break reading counts.',
  'Finally getting into it.',
  'Audiobook on the walk home.',
  'Rainy evening, perfect reading weather.',
]
const COMMENTS = [
  'Adding this to my list!',
  'Ooh, how are you finding it?',
  'Loved this one too.',
  'Okay, you convinced me.',
  'Same, that ending!',
  'Book twins again.',
  'Need your full review.',
  'This is on my nightstand right now.',
]
const CHEERS = [
  'Congrats!! Keep going.',
  'That streak though!',
  'Respect. Teach me your ways.',
  'Legend.',
  'So proud of you!',
]
const REC_NOTES = [
  'You’ll fly through this.',
  'Trust me on this one.',
  'This is so your kind of book.',
  'Perfect for your next long weekend.',
  'If you liked the last one, this is better.',
]
const TAGS = [
  'slow burn',
  'found family',
  'plot twist',
  'comfort read',
  'book club pick',
  'reread-worthy',
  'short chapters',
  'audiobook',
  'made me cry',
  'one-sitting read',
  'annotated',
  'great banter',
]
const MOODS = [
  'Cozy',
  'Dark',
  'Funny',
  'Fast-paced',
  'Literary',
  'Hopeful',
  'Emotional',
  'Mind-bending',
  'Adventurous',
  'Reflective',
]
const RATINGS = [5, 5, 4.5, 4.5, 4.5, 4, 4, 4, 3.5, 3.5, 3, 2.5]
const STREAK_MARKS = [10, 30, 60, 100, 150, 200, 365, 500, 730, 1000]

// ---------- books ----------
type Book = { id: string; title: string; page_count: number | null }
const byTitle = new Map<string, Book | null>()

async function findTitle(title: string): Promise<Book | null> {
  if (byTitle.has(title)) return byTitle.get(title)!
  const plain = title.replace(/’/g, "'")
  let found: Book | null = null
  for (const t of [title, plain]) {
    const { data } = await db
      .from('books')
      .select('id,title,page_count')
      .ilike('title', t.replace(/([%_])/g, '\\$1'))
      .is('dup_of', null)
      .eq('junk', false)
      .order('popularity', { ascending: false })
      .limit(1)
    if (data?.[0]) {
      found = data[0]
      break
    }
  }
  byTitle.set(title, found)
  return found
}

// Genre pools come from the most popular books, filtered here: a subjects filter in the
// database is slow for rare genres (no index on subjects) and hits the statement timeout.
let popular: (Book & { subjects: string[] | null })[] | null = null
const pools = new Map<string, Book[]>()
async function pool(genre: string): Promise<Book[]> {
  if (!popular) {
    popular = []
    for (let page = 0; page < 5; page++) {
      const { data, error } = await db
        .from('books')
        .select('id,title,page_count,subjects')
        .is('dup_of', null)
        .eq('junk', false)
        .not('cover_url', 'is', null)
        .order('popularity', { ascending: false })
        .range(page * 1000, page * 1000 + 999)
      if (error) throw error
      popular.push(...(data ?? []))
      await sleep(300)
    }
  }
  if (!pools.has(genre)) pools.set(genre, shuffle(popular.filter((b) => b.subjects?.includes(genre))))
  return pools.get(genre)!
}

async function books(titles: string[]): Promise<Book[]> {
  const out: Book[] = []
  for (const t of titles) {
    const b = await findTitle(t)
    if (b && !out.some((x) => x.id === b.id)) out.push(b)
  }
  return out
}

// ---------- accounts ----------
async function ensureReader(r: Reader): Promise<{ id: string; fresh: boolean }> {
  const { data: existing } = await db.from('profiles').select('id').eq('username', r.username).maybeSingle()
  let id = existing?.id as string | undefined
  if (!id) {
    const { data, error } = await db.auth.admin.createUser({
      email: `${r.username}@${DOMAIN}`,
      password: crypto.randomUUID() + crypto.randomUUID(),
      email_confirm: true,
      user_metadata: { full_name: r.name, demo: true },
    })
    if (error) throw error
    id = data.user.id
    await sleep(400)
  }
  const { error } = await db
    .from('profiles')
    .update({
      username: r.username,
      display_name: r.name,
      bio: r.bio,
      genres: r.genres,
      moods: r.moods,
      onboarded: true,
      time_zone: 'Asia/Kolkata',
      yearly_goal: r.goal,
      goal_year: 2026,
      is_demo: true,
    })
    .eq('id', id)
  if (error) throw error
  const { count } = await db.from('posts').select('id', { count: 'exact', head: true }).eq('user_id', id)
  return { id, fresh: !count }
}

type Seeded = { id: string; r: Reader; reads: { book: Book; date: string; rating: number }[]; shelf: Book[] }

async function seedReader(r: Reader, id: string): Promise<Seeded> {
  // Shelf: curated titles, topped up from the reader's genres.
  const reading = await books(r.reading)
  const want = (await books(r.want)).filter((b) => !reading.some((x) => x.id === b.id))
  const taken = new Set([...reading, ...want].map((b) => b.id))
  const reads: Book[] = (await books(r.read)).filter((b) => !taken.has(b.id))
  reads.forEach((b) => taken.add(b.id))
  for (const g of r.genres) {
    for (const b of await pool(g)) {
      if (reads.length >= r.reads) break
      if (taken.has(b.id)) continue
      reads.push(b)
      taken.add(b.id)
    }
  }
  reads.splice(r.reads)

  // Dates: the curated reads are the newest, so the books people know show up first.
  const runStart = r.streak ? r.streak - 1 + (r.endsToday ? 0 : 1) : r.lapsed![1]
  const runEnd = r.streak ? (r.endsToday ? 0 : 1) : r.lapsed![0]
  const banned = (n: number) => n <= 3 || n === runStart + 1 || n === runStart + 2
  const dated: { book: Book; date: string; precision: 'day' | 'month'; rating: number }[] = []
  const d2026 = daysAgo('2026-01-03')
  const older = Math.max(reads.length - r.reads2026, 1)
  reads.forEach((book, i) => {
    let n: number
    if (i === 0 && r.booksMilestone) n = 1
    else if (i < r.reads2026) {
      n = 4 + Math.floor(((i + rand()) * (d2026 - 4)) / r.reads2026)
      while (banned(n)) n++
      n = Math.min(n, d2026)
    } else n = d2026 + 5 + Math.floor(((i - r.reads2026 + rand()) * 700) / older)
    dated.push({ book, date: istDate(n), precision: n <= d2026 ? 'day' : 'month', rating: pickOne(RATINGS) })
  })
  dated.sort((a, b) => a.date.localeCompare(b.date))

  // 1. Reading days first, so the streak is in place when the shelf triggers run.
  const logs: {
    user_id: string
    book_id: string
    log_date: string
    pages: number | null
    minutes: number | null
    note: string | null
    created_at: string
  }[] = []
  for (let n = runEnd; n <= runStart; n++) {
    const date = istDate(n)
    const next = dated.find((d) => d.date >= date && daysAgo(d.date) >= runEnd)
    const book = next && daysAgo(next.date) <= runStart ? next.book : (reading[0] ?? reads[0])
    const byTime = rand() < 0.25
    logs.push({
      user_id: id,
      book_id: book.id,
      log_date: date,
      ...(byTime ? { minutes: int(15, 75), pages: null } : { pages: int(8, 70), minutes: null }),
      note: rand() < 0.12 || n === runEnd ? pickOne(NOTES) : null,
      created_at: at(date, int(19, 23)),
    })
  }
  await insert('reading_logs', logs)

  // 2. Shelf rows, oldest read first (triggers: read-throughs, streak, goal, books milestone).
  const reviewed = new Set(
    shuffle(dated.filter((d) => d.precision === 'day'))
      .slice(0, 5)
      .map((d) => d.book.id),
  )
  const favs = shuffle(dated.filter((d) => d.rating >= 4.5)).slice(0, 2)
  await insert('user_books', [
    ...reading.map((b) => ({
      user_id: id,
      book_id: b.id,
      status: 'reading',
      source: 'self',
      visibility: 'public',
      started_at: at(istDate(int(4, 12)), 9),
    })),
    ...want.map((b) => ({
      user_id: id,
      book_id: b.id,
      status: 'want',
      source: 'self',
      visibility: 'public',
    })),
  ])
  const readRows = dated.map((d) => ({
    user_id: id,
    book_id: d.book.id,
    status: 'read',
    source: 'self',
    visibility: 'public',
    rating: d.rating,
    favourite: favs.some((f) => f.book.id === d.book.id),
    read_precision: d.precision,
    finished_at: d.precision === 'day' ? at(d.date, int(20, 23)) : `${d.date.slice(0, 8)}15T12:00:00Z`,
    ...(reviewed.has(d.book.id)
      ? { review: pickOne(REVIEWS), review_shared: true }
      : { review: null, review_shared: false }),
  }))
  // The milestone book goes in on its own, last.
  const last = r.booksMilestone ? readRows.pop() : undefined
  await insert('user_books', readRows)
  if (last) await insert('user_books', [last])

  // Rereads: an earlier read-through of each favourite.
  await insert(
    'read_throughs',
    favs.map((f) => {
      const y = int(2021, 2024)
      const m = int(1, 7)
      return {
        user_id: id,
        book_id: f.book.id,
        started_on: `${y}-0${m}-01`,
        finished_on: `${y}-0${m + int(0, 2)}-2${int(0, 8)}`,
      }
    }),
  )

  // Moods and tags on a few reads.
  const tagRows: { user_id: string; book_id: string; kind: string; label: string }[] = []
  for (const d of shuffle(dated).slice(0, 6)) {
    for (const m of shuffle([...r.moods, ...MOODS]).slice(0, int(1, 2)))
      if (!tagRows.some((t) => t.book_id === d.book.id && t.label === m))
        tagRows.push({ user_id: id, book_id: d.book.id, kind: 'mood', label: m })
    for (const t of shuffle(TAGS).slice(0, int(0, 2)))
      tagRows.push({ user_id: id, book_id: d.book.id, kind: 'tag', label: t })
  }
  await insert('book_tags', tagRows, { upsert: true })

  // A list.
  if (r.list) {
    const { data: list, error } = await db
      .from('book_lists')
      .insert({ user_id: id, name: r.list.name, description: r.list.description, visibility: 'public' })
      .select('id')
      .single()
    if (error) throw error
    const items = shuffle([...dated.filter((d) => d.rating >= 4).map((d) => d.book), ...want]).slice(
      0,
      int(5, 8),
    )
    await insert(
      'book_list_items',
      items.map((b, i) => ({ list_id: list.id, book_id: b.id, position: i })),
    )
  }

  // 3. Posts: recent logs, recent finishes, quotes, milestones and the goal.
  const posts: Record<string, unknown>[] = []
  const { data: logRows } = await db
    .from('reading_logs')
    .select('id,book_id,log_date,created_at')
    .eq('user_id', id)
    .order('log_date', { ascending: false })
    .limit(r.streak ? 3 : 2)
  for (const l of logRows ?? [])
    posts.push({ user_id: id, kind: 'log', book_id: l.book_id, log_id: l.id, created_at: l.created_at })
  for (const d of dated.filter((x) => x.precision === 'day' && daysAgo(x.date) <= 40).slice(-3)) {
    const row = readRows.find((x) => x.book_id === d.book.id) ?? last
    posts.push({
      user_id: id,
      kind: 'finished',
      book_id: d.book.id,
      rating: d.rating,
      caption: row && 'review' in row ? row.review : null,
      created_at: at(d.date, 23, int(0, 30)),
    })
  }
  const shelfTitles = [...reading, ...dated.map((d) => d.book)]
  const quoteBooks = shelfTitles.filter((b) => Object.keys(QUOTES).some((t) => byTitle.get(t)?.id === b.id))
  for (const b of quoteBooks.slice(0, 2)) {
    const t = Object.keys(QUOTES).find((k) => byTitle.get(k)?.id === b.id)!
    const q = QUOTES[t][0]
    const { data: quote, error } = await db
      .from('quotes')
      .insert({ user_id: id, book_id: b.id, text: q.text, page: q.page })
      .select('id')
      .single()
    if (error) throw error
    posts.push({
      user_id: id,
      kind: 'quote',
      book_id: b.id,
      quote_id: quote.id,
      created_at: at(istDate(int(0, 6)), int(8, 22)),
    })
  }
  await insert('posts', posts)

  // Streak milestones: the trigger posted the highest one just now; date it, and post the
  // earlier ones of this run on the days they happened.
  const runFirst = istDate(runStart)
  const { data: marks } = await db
    .from('user_milestones')
    .select('value,run_start,post_id')
    .eq('user_id', id)
    .eq('kind', 'streak')
  for (const m of marks ?? []) {
    const when = at(
      new Date(Date.parse(m.run_start) + (m.value - 1) * DAY).toISOString().slice(0, 10),
      int(20, 22),
    )
    if (m.post_id) await db.from('posts').update({ created_at: when }).eq('id', m.post_id)
    else if (m.run_start === runFirst) {
      const { data: p } = await db
        .from('posts')
        .insert({ user_id: id, kind: 'milestone', caption: `streak:${m.value}`, created_at: when })
        .select('id')
        .single()
      await db
        .from('user_milestones')
        .update({ post_id: p!.id })
        .eq('user_id', id)
        .eq('kind', 'streak')
        .eq('value', m.value)
        .eq('run_start', m.run_start)
    }
  }
  // A lapsed reader's old run: milestones posted back then.
  if (!r.streak && r.lapsed) {
    const len = r.lapsed[1] - r.lapsed[0] + 1
    for (const v of STREAK_MARKS.filter((x) => x <= len)) {
      const when = at(istDate(r.lapsed[1] - v + 1), 21)
      const { data: p } = await db
        .from('posts')
        .insert({ user_id: id, kind: 'milestone', caption: `streak:${v}`, created_at: when })
        .select('id')
        .single()
      await db
        .from('user_milestones')
        .upsert({ user_id: id, kind: 'streak', value: v, run_start: istDate(r.lapsed[1]), post_id: p!.id })
    }
  }
  // Books milestone: date it with the book's finish. Goal: date it with the book that reached it.
  if (last) {
    await db
      .from('posts')
      .update({ created_at: at(istDate(1), 23, 40) })
      .eq('user_id', id)
      .eq('kind', 'milestone')
      .like('caption', 'books:%')
  }
  // Row triggers in one bulk insert all see the whole batch, so the trigger can pick an early
  // book; point the goal post at the book that really reached the goal, on its day.
  const { data: goalPost } = await db
    .from('posts')
    .select('id')
    .eq('user_id', id)
    .eq('kind', 'goal')
    .maybeSingle()
  const reached = dated.filter((x) => x.date >= '2026-01-01')[r.goal - 1]
  if (goalPost && reached)
    await db
      .from('posts')
      .update({ book_id: reached.book.id, created_at: at(reached.date, 23, 50) })
      .eq('id', goalPost.id)
  const { data: prof } = await db.from('profiles').select('streak_days,best_streak').eq('id', id).single()
  console.log(
    `  ${r.username}: ${dated.length} read, ${logs.length} reading days, streak ${prof?.streak_days} (best ${prof?.best_streak}), ${posts.length} posts`,
  )
  return { id, r, reads: dated, shelf: [...reading, ...want, ...dated.map((d) => d.book)] }
}

// ---------- social ----------
async function social(seeded: Seeded[], allDemo: string[], ownerId: string | undefined) {
  // Follows: each new reader follows the other sample readers, most of the time.
  const follows: { follower_id: string; followee_id: string }[] = []
  for (const s of seeded)
    for (const o of allDemo)
      if (o !== s.id && rand() < 0.75)
        follows.push({ follower_id: s.id, followee_id: o }, { follower_id: o, followee_id: s.id })
  if (ownerId)
    for (const s of seeded) {
      follows.push({ follower_id: ownerId, followee_id: s.id })
      if (rand() < 0.6) follows.push({ follower_id: s.id, followee_id: ownerId })
    }
  const uniq = [...new Map(follows.map((f) => [f.follower_id + f.followee_id, f])).values()]
  await insert('follows', uniq, { upsert: true })
  const followers = (u: string) =>
    uniq.filter((f) => f.followee_id === u && f.follower_id !== ownerId).map((f) => f.follower_id)
  const mutual = (a: string, b: string) =>
    uniq.some((f) => f.follower_id === a && f.followee_id === b) &&
    uniq.some((f) => f.follower_id === b && f.followee_id === a)

  // Recs between mutual sample readers, some shared to the feed.
  const recs: Record<string, unknown>[] = []
  const recPosts: Record<string, unknown>[] = []
  for (const s of seeded) {
    const friends = shuffle(allDemo.filter((o) => o !== s.id && mutual(s.id, o))).slice(0, 2)
    for (const to of friends) {
      const loved = shuffle(s.reads.filter((d) => d.rating >= 4.5))[0]
      if (!loved) continue
      const created = at(istDate(int(0, 9)), int(10, 22))
      const note = pickOne(REC_NOTES)
      recs.push({ from_user: s.id, to_user: to, book_id: loved.book.id, note, created_at: created })
      if (rand() < 0.4)
        recPosts.push({
          user_id: s.id,
          kind: 'recommended',
          book_id: loved.book.id,
          caption: note,
          created_at: created,
        })
    }
  }
  await insert('friend_recs', recs, { upsert: true, onConflict: 'from_user,to_user,book_id' })
  await insert('posts', recPosts)

  // Cheers and comments on the new readers' posts, from people who follow them.
  const ids = seeded.map((s) => s.id)
  const { data: posts } = await db
    .from('posts')
    .select('id,user_id,kind,created_at')
    .in('user_id', ids)
    .limit(1000)
  const kudos: Record<string, unknown>[] = []
  const comments: Record<string, unknown>[] = []
  for (const p of posts ?? []) {
    const fans = shuffle(followers(p.user_id))
    const big = p.kind === 'milestone' || p.kind === 'goal'
    const t0 = Date.parse(p.created_at)
    const later = () => new Date(Math.min(NOW - 60_000, t0 + int(10, 600) * 60_000)).toISOString()
    for (const f of fans.slice(0, big ? int(4, 9) : int(0, 5)))
      kudos.push({ post_id: p.id, user_id: f, created_at: later() })
    if (fans.length && (big || rand() < 0.2))
      comments.push({
        post_id: p.id,
        user_id: fans[0],
        body: big ? pickOne(CHEERS) : pickOne(COMMENTS),
        created_at: later(),
      })
  }
  // A few cheers on the owner's latest posts.
  if (ownerId) {
    const { data: mine } = await db
      .from('posts')
      .select('id,created_at')
      .eq('user_id', ownerId)
      .order('created_at', { ascending: false })
      .limit(6)
    for (const p of mine ?? [])
      for (const f of shuffle(ids).slice(0, int(1, 3)))
        kudos.push({
          post_id: p.id,
          user_id: f,
          created_at: new Date(
            Math.min(NOW - 60_000, Date.parse(p.created_at) + int(10, 300) * 60_000),
          ).toISOString(),
        })
  }
  await insert('kudos', kudos, { upsert: true })
  await insert('comments', comments)
  console.log(
    `  social: ${uniq.length} follows, ${recs.length} recs, ${kudos.length} cheers, ${comments.length} comments`,
  )
}

// ---------- run ----------
const list = ONLY ? READERS.filter((r) => r.username === ONLY) : READERS
if (!list.length) throw new Error(`No reader ${ONLY}`)
let ownerId: string | undefined
if (OWNER) {
  const { data } = await db.from('profiles').select('id').eq('username', OWNER).single()
  ownerId = data!.id
}

// The three older sample readers get the flag and a bio too.
const OLD = {
  priya_reads: 'Sample reader. Cozy fantasy and happy endings.',
  arjun_pages: 'Sample reader. Thrillers and science fiction, fast.',
  meera_lit: 'Sample reader. Literary fiction and old classics.',
}
for (const [u, bio] of Object.entries(OLD))
  await db.from('profiles').update({ is_demo: true, bio }).eq('username', u)

const seeded: Seeded[] = []
for (const r of list) {
  const { id, fresh } = await ensureReader(r)
  if (!fresh) {
    console.log(`  ${r.username}: already has posts, skipped`)
    continue
  }
  seeded.push(await seedReader(r, id))
}
const { data: demo } = await db.from('profiles').select('id').eq('is_demo', true)
if (seeded.length)
  await social(
    seeded,
    (demo ?? []).map((d) => d.id),
    ownerId,
  )
console.log('Done.')
