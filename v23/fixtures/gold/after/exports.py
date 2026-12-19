"""Build image names for a batch export."""

from accession import shelf_mark as mark


def _image_stem(code, view):
    return f"{mark(code)}_{view.lower()}"


def image_pair(code, view):
    """Name the master and preview files, e.g. image_pair("bx/37", "Front")."""
    stem = _image_stem(code, view)
    return {"master": stem + ".tif", "preview": stem + ".jpg"}


def contact_sheet(code):
    """Name the PDF containing all views of an item."""
    return mark(code) + "_sheet.pdf"
