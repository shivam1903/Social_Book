-- Two more shelves (Paused, Did not finish) and a source for books brought in from a
-- Goodreads or StoryGraph export. A friend's rec follows the receiver's shelf, so it gets the
-- same two states (see friend_rec_sync, which casts the shelf status to a rec status).
alter type public.shelf_status add value if not exists 'paused';
alter type public.shelf_status add value if not exists 'dnf';
alter type public.rec_status add value if not exists 'paused';
alter type public.rec_status add value if not exists 'dnf';
alter type public.book_source add value if not exists 'import';
