/**
 * Every line of witty UI copy lives here, so the voice stays consistent and new lines get
 * reviewed in one place. The voice: a well-read friend with a wink. Warm, quick and bookish,
 * never snarky about what people read. Shelf names, field labels and destructive actions stay
 * plain. Keep sentences under 15 words, Indian English spelling, no emoji.
 */
/**
 * Rotating lines: a group of variants for one spot. A spot keeps the same line while you stay
 * on a page (so it never flickers on re-render) and gets a fresh one, never the same as last
 * time, when you come back to the page. Keep every variant equally clear: rotate the flavour,
 * never the meaning. Tab names, button labels and shelf names stay single and plain.
 */
type Lines = readonly [string, ...string[]]

const chosen = new Map<string, { visit: string; i: number }>()

/** One visit to a page: React Router gives each navigation its own history key. */
function currentVisit(): string {
  if (typeof window === 'undefined') return ''
  const state: unknown = window.history.state
  const key = state && typeof state === 'object' && 'key' in state ? String(state.key) : ''
  return `${window.location.pathname}#${key}`
}

/** Picks the line for `key`, stable for one visit to a page. Exported for tests. */
export function vary(key: string, options: Lines): string {
  const visit = currentVisit()
  const prev = chosen.get(key)
  if (prev && prev.visit === visit && prev.i < options.length) return options[prev.i]
  let i = Math.floor(Math.random() * options.length)
  if (options.length > 1 && prev && i === prev.i) i = (i + 1) % options.length
  chosen.set(key, { visit, i })
  return options[i]
}

/** Turns a group of variant lists into an object whose fields read as one picked line. */
function rotating<O extends Record<string, Lines>>(group: string, o: O): { readonly [K in keyof O]: string } {
  const out = {} as { [K in keyof O]: string }
  for (const k of Object.keys(o) as (keyof O & string)[]) {
    Object.defineProperty(out, k, { enumerable: true, get: () => vary(`${group}.${k}`, o[k]) })
  }
  return out
}

/** Every variant, for tests that need to accept any of them. */
export const lines = {
  /** While something loads: one short line, in the library voice. */
  loading: {
    feedMore: ['Fetching the next chapter…', 'Turning the page…', 'More stories coming off the cart…'],
    comments: ['Gathering the margin notes…', 'Collecting the comments…', 'Reading the margins…'],
    log: ['Finding your bookmark…', 'Opening to the right page…', 'Finding where you left off…'],
    notifications: ['Checking the returns slot…', 'Sorting the post…', 'Peeking in the book drop…'],
    reader: [
      'Pulling their library card…',
      'Looking up this reader…',
      'Finding their corner of the library…',
    ],
    shelves: ['Dusting the shelves…', 'Straightening the spines…', 'Counting your books…'],
    book: ['Fetching it from the stacks…', 'Climbing the library ladder…', 'Finding it on the shelf…'],
    description: ['Reading the back cover…', 'Flipping to the blurb…'],
    followList: ['Taking the register…', 'Calling the roll…', 'Checking the guest list…'],
    sentRecs: ['Checking the outgoing post…', 'Looking through the notes you sent…'],
    diary: ['Opening the diary…', 'Flipping through your entries…', 'Finding the right notebook…'],
    series: ['Lining up the volumes…', 'Putting the books in order…'],
    friendShelves: ['Peeking at their shelves…', 'Browsing their bookcase…'],
    bookClub: ['Rounding up your book club…', 'Gathering your reading friends…'],
  },
  /** Empty shelves, lists and pages. Titles rotate too; button labels stay single. */
  empty: {
    feed: [
      'The reading room is quiet. Too quiet.',
      'Not a page rustling in here yet.',
      'All quiet in the reading room.',
      'Nobody’s turned a page here yet.',
    ],
    comments: [
      'No margin notes yet. Scribble the first one.',
      'No comments yet. Start the conversation.',
      'Clean margins so far. Be the first to write in them.',
    ],
    upNext: [
      'Your to-be-read pile is suspiciously short. Grab a few from Picks or Lists.',
      'Nothing waiting in your to-be-read pile. Picks and Lists can fix that.',
      'An empty to-be-read pile? Raid Picks or Lists for a few.',
    ],
    notificationsTitle: ['No letters in the book drop', 'Nothing new in the post', 'All caught up'],
    notifications: [
      'When a reader follows you or a friend slips you a book, you’ll find the note here.',
      'New followers and books from friends show up here.',
      'When someone follows you or recommends a book, the note lands here.',
    ],
    readerActivity: [
      'Their pages are still blank.',
      'No reading logged here yet.',
      'Nothing on their page yet.',
    ],
    shelf: [
      'Every great reader started with one book they swore they would get to. Add yours.',
      'Shelves look better with books on them. Add your first.',
      'Start with one book you loved. The rest will follow.',
    ],
    shelfTitle: ['Just dust and possibility', 'Empty shelves, big plans', 'Room for a whole library'],
    tbrTitle: [
      'Your TBR pile is suspiciously light',
      'Nothing in your TBR pile yet',
      'Your TBR pile has room to grow',
    ],
    showMyType: ['Show me my type'],
    pasteReel: ['Paste a Reel or Short'],
    genres: ['No favourite genres yet.', 'No favourite genres picked yet.'],
    book: ['This one’s gone missing from the stacks.', 'We couldn’t find this book.'],
    description: ['The back cover is blank on this one.', 'No description for this book yet.'],
    theirFollowers: [
      'No followers yet. A quiet corner of the library.',
      'No followers yet. Be the first to follow.',
    ],
    myFollowers: [
      'No followers yet. Every great author started with zero.',
      'No followers yet. Share a quote and readers will find you.',
    ],
    theirFollowing: ['Not following anyone yet. A lone reader.', 'Not following anyone yet.'],
    myFollowing: [
      'You’re not following anyone yet. Reading is better with company.',
      'You’re not following anyone yet. Find a few readers to follow.',
    ],
    sentRecs: [
      'No books passed along yet. Open any book and tap Recommend to slip it to a friend.',
      'You haven’t recommended a book yet. Tap Recommend on any book page.',
    ],
    fromFriends: [
      'No books slipped your way yet.',
      'No recommendations from friends yet.',
      'Your friends haven’t sent you a book yet.',
    ],
    diary: [
      'Your reading diary is a fresh notebook. Log a session and the first entry appears here.',
      'No entries yet. Log today’s reading to start your diary.',
    ],
    series: [
      'The volumes of this saga are still hiding from our catalogue.',
      'We haven’t found the other books in this series yet.',
    ],
    theirRead: ['The Read shelf is still bare.', 'Nothing on their Read shelf yet.'],
    theirWant: ['Their to-be-read pile is empty, for now.', 'Nothing on their Want to read shelf yet.'],
    importNone: [
      'Not a single book in there. Plot twist.',
      'No book titles found in there.',
      'We couldn’t spot any books in that one.',
    ],
    notInCatalogue: ['Not on our shelves yet.', 'Not in our catalogue yet.'],
    socialFilter: ['No one in the reading room has linked that yet.', 'No one here has linked that yet.'],
    heatmapDay: ['A blank page this day.', 'No reading logged this day.'],
    nightstand: ['Your nightstand is empty.', 'Nothing on your nightstand yet.', 'No book in progress yet.'],
  },
  /** Said before the reader's first name, as "Good morning, Asha". */
  greetings: {
    morning: ['Good morning', 'Morning', 'Rise and read', 'Top of the morning'],
    afternoon: ['Good afternoon', 'Afternoon', 'Hello there', 'Happy afternoon'],
    evening: ['Good evening', 'Evening', 'Cosy evening', 'Hello there'],
    late: ['Burning the midnight oil', 'Still up', 'Up past bedtime', 'One more chapter'],
  },
  feed: {
    headlineQuiet: [
      'What’s on your nightstand today?',
      'Which book is calling you today?',
      'Got a few pages in you today?',
      'What are you reading today?',
    ],
  },
  /** When something goes wrong: say what happened and what to do next. */
  errors: {
    feed: [
      'The feed slipped behind the shelf. Pull to try again.',
      'We couldn’t load the feed. Pull to try again.',
    ],
    generic: ['That page got stuck. Try once more.', 'Something went wrong. Try once more.'],
  },
} as const satisfies Record<string, Record<string, Lines>>

export const copy = {
  loading: rotating('loading', lines.loading),
  /** While something saves or works. */
  saving: {
    log: 'Pressing the bookmark in…',
    logEdit: 'Inking it in…',
    quote: 'Pinning it to the board…',
    crop: 'Trimming the margins…',
    ocr: 'Squinting at the page…',
    recommend: 'Sliding it across the table…',
    photo: 'Developing the photo…',
    shelfPhoto: 'Reading the spines…',
  },
  empty: rotating('empty', lines.empty),
  /** Lines from the redesign spec, used as the new components land. */
  streak: {
    title: (day: number) => `Day ${day}. Don’t break the spine.`,
    helper: (next: number) => `One page today and it’s Day ${next}`,
    done: 'Today’s pages are in. The spine holds.',
    start: 'Day 1 starts with one page.',
    startHelper: 'Log any reading today to light the flame',
    sticker: (days: number) => `${days}-day streak`,
  },
  feed: {
    greetings: rotating('greetings', lines.greetings),
    headlinePre: 'Your friends turned',
    headlinePost: 'today',
    get headlineQuiet() {
      return vary('feed.headlineQuiet', lines.feed.headlineQuiet)
    },
    /**
     * Each post type has a handful of lines; a post always gets the same one (picked from its
     * id), so the feed varies without a post changing on refresh. Lines end where the book's
     * title goes.
     */
    pages: [
      (n: number) => `turned ${n} ${n === 1 ? 'page' : 'pages'} of`,
      (n: number) => `devoured ${n} ${n === 1 ? 'page' : 'pages'} of`,
      (n: number) => `moved the bookmark ${n} ${n === 1 ? 'page' : 'pages'} deeper into`,
      (n: number) => `flew through ${n} ${n === 1 ? 'page' : 'pages'} of`,
      (n: number) => `added ${n} ${n === 1 ? 'page' : 'pages'} to the adventure in`,
      (n: number) => `wandered ${n} ${n === 1 ? 'page' : 'pages'} further into`,
    ],
    minutes: [
      (n: number) => `lost ${n} minutes inside`,
      (n: number) => `spent ${n} happy minutes with`,
      (n: number) => `disappeared for ${n} minutes into`,
      (n: number) => `traded ${n} minutes of real life for`,
      (n: number) => `curled up for ${n} minutes with`,
    ],
    bookmark: [
      (n: number) => `moved their bookmark to page ${n} in`,
      (n: number) => `tucked their bookmark in at page ${n} of`,
      (n: number) => `picked up where they left off, page ${n} of`,
    ],
    session: [
      'slipped between the covers of',
      'stole a quiet moment with',
      'opened up',
      'went back to the world of',
      'kept the story going in',
    ],
    finished: [
      'closed the cover on',
      'reached the last page of',
      'said goodbye to the characters of',
      'just finished',
      'can add another spine to the shelf:',
      'turned the final page of',
    ],
    quote: [
      'underlined a line in',
      'caught a line worth stealing from',
      'folded a page corner in',
      'found words to keep in',
      'highlighted something good in',
    ],
    recommended: [
      'is passing around',
      'can’t stop talking about',
      'thinks you should read',
      'is pressing a copy of this into hands:',
      'is shouting from the stacks about',
    ],
    goal: [
      (goal: number) => `smashed their ${goal}-book reading goal!`,
      (goal: number) => `just shelved book number ${goal}. Goal reached!`,
      (goal: number) => `read all ${goal} books they promised themselves this year.`,
      (goal: number) => `finished the ${goal}-book dare. Bragging rights unlocked.`,
      (goal: number) => `hit ${goal} books for the year. Every page from here is a bonus.`,
    ],
    goalBanner: (year: number) => `${year} goal reached`,
    goalLast: 'The book that sealed it',
    /** Milestone posts: a streak of n days, or n books read in all. */
    streakMilestone: [
      (n: number) => `has read ${n} days in a row!`,
      (n: number) => `kept the reading flame lit for ${n} straight days.`,
      (n: number) => `hit a ${n}-day reading streak. The spine holds!`,
      (n: number) => `showed up for books ${n} days running.`,
    ],
    booksMilestone: [
      (n: number) => `just finished book number ${n}!`,
      (n: number) => `has now read ${n} books. What a shelf.`,
      (n: number) => `reached ${n} books read. Time for a bigger bookcase.`,
      (n: number) => `crossed the ${n}-book mark.`,
    ],
    streakBanner: 'Day streak',
    booksBanner: 'Books read',
    milestoneNext: (n: number) => `Next stop: ${n}`,
    cheers: 'Cheers',
  },
  book: {
    tbrAdded: 'It’s on your TBR pile',
    verdict: 'Your rating',
    reread: 'Read it again',
    readCount: (n: number) =>
      n === 1
        ? 'Read once'
        : n === 2
          ? 'Read twice. A comfort book?'
          : `Read ${n} times. Clearly a favourite.`,
    addEarlier: 'Add an earlier read',
    moodsTitle: 'Moods',
    moodsHint: (n: number) => `Pick up to ${n}. The numbers are other readers.`,
    tagsTitle: 'Tags',
    reviewsTitle: (n: number) => (n === 1 ? 'One review' : `${n} reviews`),
    rereadHelper: 'Your first read stays in your history.',
    whoPeeks: 'Who gets to peek',
    privateHelper: 'Private books stay secret, but still whisper to your For you picks.',
    remove: 'Take it off my shelves',
    marginNotes: 'Your margin notes',
    dnf: 'Did not finish (no shame)',
    match: 'Your type.',
    passIt: 'Pass it to a friend',
  },
  log: {
    title: 'Today’s chapter',
    bookmark: 'Where’s the bookmark now?',
    vibe: 'Vibe check',
    note: 'Margin note',
    quote: 'Caught a line worth stealing?',
    quoteHelper: 'Snap it, highlight it, turn it into a quote card',
    preview: (day: number) => `Save it and it’s Day ${day}.`,
    record: (best: number) =>
      best > 0 ? `Your record is ${best}. No pressure.` : 'Every streak starts somewhere.',
    saveFor: (day: string) => `Bookmark ${day}`,
    noBookmark: 'No bookmark in this one yet. Where did you get to?',
    pagePlaceholder: 'Page number',
    startedFrom: 'Already read before this? Up to page',
    pagesToday: (n: number, today: boolean) =>
      `That’s ${n} ${n === 1 ? 'page' : 'pages'}${today ? ' today' : ''}.`,
    reachesEnd: (n: number) => `${n} ${n === 1 ? 'page' : 'pages'}, and that’s the last page!`,
    pastEnd: (n: number, total: number) =>
      `${n} ${n === 1 ? 'page' : 'pages'}. That’s past the ${total} pages we know of, fine if your edition is longer.`,
    behind: (page: number) =>
      `That’s behind your bookmark (page ${page}). Saving moves the bookmark back, no pages logged.`,
    same: (page: number) => `Your bookmark is already on page ${page}.`,
    between: 'You logged this book on a later day too, so we’ll fit this one in between.',
    movedBack: (page: number) => `Bookmark moved back to page ${page}.`,
    loggedPages: (n: number, page: number) =>
      `Logged ${n} ${n === 1 ? 'page' : 'pages'}, bookmark on page ${page}`,
    lastPage: 'That’s the last page. Finished it?',
    save: 'Bookmark today',
    finished: (title: string) => `That’s a wrap on ${title}!`,
    brag: 'Brag a little',
  },
  bookmark: {
    fix: 'Fix my bookmark',
    fixHelp: 'Bookmark in the wrong spot? Pop it on the right page. No pages get logged.',
    save: 'Move bookmark',
    editPages: 'Edit pages',
    editPagesHelp: (catalogue: number | null) =>
      catalogue
        ? `Your copy longer or shorter than ${catalogue} pages? Tell us its last page.`
        : 'How many pages does your copy have?',
    savePages: 'Save pages',
    resetPages: 'Use the usual count',
    log: 'Log',
    pastPage: (n: number) => `Past page ${n}`,
    stoppedAt: 'Bookmark left on',
    eta: (days: number) =>
      days === 1
        ? 'About a day to the last page at your pace.'
        : `About ${days} days to finish at your pace.`,
    importTitle: 'Where are you in these books?',
    importHelp: 'Pop in the page you’re on and we’ll keep your bookmark. No pages get logged.',
    importSave: 'Save bookmarks',
    importSkip: 'Skip for now',
    importSaved: 'Bookmarks in. Your nightstand knows where you are.',
    halfway: 'is halfway through',
    finishedNote: 'just finished',
    finishRest: (n: number) => `We’ll log the last ${n} ${n === 1 ? 'page' : 'pages'} for today too.`,
  },
  picks: {
    top: 'Librarian’s top pick',
    rows: {
      friend: 'On your friends’ nightstands',
      video: 'From videos you imported',
      taste: 'Like the books you love',
    },
  },
  series: {
    notDone: (after: string) => `${after} ended. The story isn’t done with you.`,
  },
  finished: {
    titlePre: 'That’s a wrap on',
    sticker: (n: number, goal: number) => `Book ${n} of ${goal}`,
    goalLeft: (n: number, goal: number) =>
      `Book ${n} of your ${goal}-book dare. ${goal - n} more and you get bragging rights.`,
    goalReached: (goal: number) =>
      `That’s your ${goal}-book dare done. Every book from here is a bonus round.`,
    noGoal: 'Another spine on the shelf. Your For you picks just got smarter.',
    review: 'Write a review',
    close: 'Done',
  },
  social: {
    tasteTwins: 'Taste twins',
    bookClub: 'Find more readers',
  },
  lists: {
    title: 'Your lists',
    hint: 'Shelves sort books by status. Lists sort them by whatever you like.',
    pickerTitle: 'Add to a list',
    pickerEmpty: 'No lists yet. Name your first one below.',
    namePlaceholder: 'Books that made me cry',
    empty: 'Not a single list yet. Every great library starts with one odd category.',
    emptyList: 'An empty list, waiting for its first book. Add one from any book page.',
    theirEmpty: 'No lists here yet.',
  },
  errors: rotating('errors', lines.errors),
  /** New readers: skipping the optional onboarding chapters, and what's left on the feed. */
  welcome: {
    skipRest: 'Skip the rest, take me to my feed',
    leftoversTitle: 'A few pages left in your welcome',
    leftoversSub: 'No rush. Pick these up whenever you like.',
    leftoversDone: 'Got it',
    bookshelf: 'Bring your bookshelf',
    socials: 'Link your socials',
    crew: 'Find your reading crew',
    firstLogTitle: 'Day one starts with a single page',
    firstLogSub: (title: string) => `Which page did you reach in ${title}? That’s your streak, begun.`,
    firstLogCta: 'Log my first page',
    pickTitle: 'What’s on your nightstand?',
    pickSub: 'Pick the book you’re reading now, then tell us the page you reached.',
    pickCta: 'Pick my current book',
    pickThis: 'Reading this',
    later: 'Later',
  },
  /** Helper text and hints under headings and in fields. */
  hints: {
    reviewShared: 'Shared on the book page and in the feed.',
    upNext: 'Your to-be-read pile, stacked with the best fit on top.',
    lists: 'Tell us a mood and our librarian pulls a stack, fresh off the cart.',
    fromFriends:
      'Books your friends slipped into your hands. They’re waiting on your Want to read shelf too.',
    picks:
      'Hand-picked by our librarian: books that rhyme with the ones you love, plus friends’ and video picks.',
    log: 'Which page did you reach today? We’ll count the pages for you.',
    logNote: 'A thought from the margins (optional)',
    finished: 'The final page! How was it?',
    addPast: 'Snap your shelf, add a whole series, or search',
    importVideo: 'Rescue picks from Shorts, Reels or screenshots',
    comment: 'Leave a note in the margin',
    bookSearch: 'A title, an author, a half-remembered name',
    people: 'Every good book club starts with one follow. Their reading and quotes land in your feed.',
    moveIn: 'Move your whole library in, boxes and all, in one go.',
    importVideoPage:
      'Spotted a reel or short raving about books? Rescue the titles and see which ones suit your shelf.',
    addPastPage:
      'Every book you’ve loved deserves a spot. Snap your bookshelf, pick a whole series, or search.',
    importKeepOpen: 'Keep this page open while we unpack the boxes. Big libraries take a few minutes.',
    importStopped: 'The move stopped partway.',
    importDone: 'Every box unpacked.',
    bio: 'Your reading life in a line, like a blurb',
    socials: 'Leave a trail of breadcrumbs: readers can tap these on your profile to find you.',
    reviewPrivate: 'A diary entry: only you can see it unless you share it.',
    heatmap: 'Tap a day to flip back to what you read.',
    diary:
      'Your reading diary. Fix a day, the page you reached or the note, or add a quote from that sitting.',
    listsPick: 'Pick a mood, a genre, or describe it',
    nextInSeries: 'The saga continues',
    quoteNoBook: 'Pick a book from the Log tab first, so we know whose words these are.',
    appearance: 'Light, dark, or follow your device.',
  },
} as const
