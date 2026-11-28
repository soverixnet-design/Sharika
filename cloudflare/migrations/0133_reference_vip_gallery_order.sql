-- Keep the four featured artworks together ahead of the original seed catalogue.
UPDATE sharika_room_theme_catalog SET sort_order=id+4 WHERE id BETWEEN 1 AND 20 AND sort_order=id;
