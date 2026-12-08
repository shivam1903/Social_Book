/**
 * Every line of witty UI copy lives here, so the voice stays consistent and new lines get
 * reviewed in one place. The voice: a well-read friend with a wink. Warm, quick and bookish,
 * never snarky about what people read. Shelf names, field labels and destructive actions stay
 * plain. Keep sentences under 15 words, Indian English spelling, no emoji.
 */
export const copy = {
  /** While something loads: one short line, in the library voice. */
  loading: {
    feedMore: 'Fetching the next chapter…',
    comments: 'Gathering the margin notes…',
    log: 'Finding your bookmark…',
    notifications: 'Checking the returns slot…',
    reader: 'Pulling their library card…',
    shelves: 'Dusting the shelves…',
    book: 'Fetching it from the stacks…',
    description: 'Reading the back cover…',
    followList: 'Taking the register…',
    sentRecs: 'Checking the outgoing post…',
    diary: 'Opening the diary…',
    series: 'Lining up the volumes…',
    friendShelves: 'Peeking at their shelves…',
    bookClub: 'Rounding up your book club…',
  },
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
  /** Empty shelves, lists and pages. */
  empty: {
    feed: 'The reading room is quiet. Too quiet.',
    comments: 'No margin notes yet. Scribble the first one.',
    upNext: 'Your to-be-read pile is suspiciously short. Grab a few from Picks or Lists.',
    notificationsTitle: 'No letters in the book drop',
    notifications: 'When a reader follows you or a friend slips you a book, you’ll find the note here.',
    readerActivity: 'Their pages are still blank.',
    shelf: 'Every great reader started with one book they swore they would get to. Add yours.',
    shelfTitle: 'Just dust and possibility',
    tbrTitle: 'Your TBR pile is suspiciously light',
    showMyType: 'Show me my type',
    pasteReel: 'Paste a Reel or Short',
    genres: 'No favourite genres yet.',
    book: 'This one’s gone missing from the stacks.',
    description: 'The back cover is blank on this one.',
    theirFollowers: 'No followers yet. A quiet corner of the library.',
    myFollowers: 'No followers yet. Every great author started with zero.',
    theirFollowing: 'Not following anyone yet. A lone reader.',
    myFollowing: 'You’re not following anyone yet. Reading is better with company.',
    sentRecs: 'No books passed along yet. Open any book and tap Recommend to slip it to a friend.',
    fromFriends: 'No books slipped your way yet.',
    diary: 'Your reading diary is a fresh notebook. Log a session and the first entry appears here.',
    series: 'The volumes of this saga are still hiding from our catalogue.',
    theirRead: 'The Read shelf is still bare.',
    theirWant: 'Their to-be-read pile is empty, for now.',
    importNone: 'Not a single book in there. Plot twist.',
    notInCatalogue: 'Not on our shelves yet.',
    socialFilter: 'No one in the reading room has linked that yet.',
    heatmapDay: 'A blank page this day.',
    nightstand: 'Your nightstand is empty.',
  },
  /** When something goes wrong: say what happened and what to do next. */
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
    greetings: {
      morning: 'Good morning',
      afternoon: 'Good afternoon',
      evening: 'Good evening',
      late: 'Burning the midnight oil',
    },
    headlinePre: 'Your friends turned',
    headlinePost: 'today',
    headlineQuiet: 'What’s on your nightstand today?',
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
    save: 'Bookmark today',
    finished: (title: string) => `That’s a wrap on ${title}!`,
    brag: 'Brag a little',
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
  errors: {
    feed: 'The feed slipped behind the shelf. Pull to try again.',
    generic: 'That page got stuck. Try once more.',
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
    log: 'Which pages did you wander through today?',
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
    diary: 'Your reading diary. Fix a day, the pages or the note, or add a quote from that sitting.',
    listsPick: 'Pick a mood, a genre, or describe it',
    nextInSeries: 'The saga continues',
    quoteNoBook: 'Pick a book from the Log tab first, so we know whose words these are.',
    appearance: 'Light, dark, or follow your device.',
  },
} as const
