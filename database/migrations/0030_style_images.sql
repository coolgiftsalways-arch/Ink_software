-- Tattoo style pictures shown on the booking page. One picture per style.
ALTER TYPE photo_kind ADD VALUE IF NOT EXISTS 'style';
