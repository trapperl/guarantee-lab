def language_tag(language, region):
    """Format a pair of two-letter ASCII codes for display."""
    return language.lower() + "-" + region.lower()
