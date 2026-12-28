-- where the preview picture is in the bucket, like 'previews/110-1767000000000.jpg'; '' = no picture
ALTER TABLE videos ADD COLUMN preview TEXT NOT NULL DEFAULT '';
