def ingredients(bowl):
    """Ingredient names in the order used at the prep counter."""
    recipes = {
        "garden": ["greens", "tomato", "beans"],
        "harbor": ["rice", "salmon", "lemon"],
        "sunrise": ["oats", "apple", "yogurt"],
    }
    return recipes[bowl]
