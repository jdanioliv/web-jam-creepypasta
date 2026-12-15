Drop raw photos here, named after their slot (e.g. tallman.jpg), then run from the project folder:

    python tools/bake_images.py

That bakes every photo into assets/img/<slot>.webp and updates the manifest. The page picks them up automatically.
See every slot, its effect and what photo to use with:

    python tools/bake_images.py --list

Faces (house / mannequin slots): use mannequin or statue photos, not portraits of real people.
Record every photo's source and license in assets/CREDITS.txt.
