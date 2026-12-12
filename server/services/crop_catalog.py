"""
Static agronomy knowledge used by the crop advisor.

Everything the advisor needs to rank crops lives here, so the
ranking itself never needs an AI call. Values are planning-level
figures for the Kisii highlands, not field prescriptions.

Row format:
    id, name, category, days_to_maturity, perennial,
    ideal_temp (lo, hi)  - mean temperature that gives full score,
    limit_temp (lo, hi)  - mean temperature outside which score is 0,
    rain_need (lo, hi)   - rainfall (mm) over the whole cycle if rainfed
"""

from typing import Dict, List, Optional

_ROWS = [
    # Cereals
    ("maize", "Maize", "cereal", 120, False, (18, 27), (10, 34), (450, 800)),
    ("wheat", "Wheat", "cereal", 120, False, (15, 22), (8, 28), (350, 600)),
    ("rice", "Rice", "cereal", 120, False, (22, 30), (16, 35), (800, 1500)),
    ("sorghum", "Sorghum", "cereal", 100, False, (22, 30), (15, 36), (350, 600)),
    ("finger-millet", "Finger Millet", "cereal", 90, False, (18, 28), (12, 32), (300, 500)),
    ("pearl-millet", "Pearl Millet", "cereal", 80, False, (24, 32), (18, 38), (250, 450)),
    ("barley", "Barley", "cereal", 120, False, (12, 20), (6, 26), (300, 500)),
    # Legumes
    ("beans", "Beans", "legume", 90, False, (16, 24), (10, 30), (300, 500)),
    ("cowpeas", "Cowpeas", "legume", 80, False, (20, 30), (14, 35), (250, 450)),
    ("green-grams", "Green Grams", "legume", 70, False, (22, 30), (16, 36), (250, 400)),
    ("pigeon-peas", "Pigeon Peas", "legume", 150, False, (20, 28), (15, 35), (400, 800)),
    ("groundnuts", "Groundnuts", "legume", 110, False, (20, 28), (15, 33), (400, 650)),
    ("soybeans", "Soybeans", "legume", 100, False, (20, 28), (15, 32), (400, 650)),
    ("chickpeas", "Chickpeas", "legume", 100, False, (16, 24), (10, 30), (250, 400)),
    # Tubers
    ("irish-potatoes", "Irish Potatoes", "tuber", 100, False, (13, 20), (7, 25), (350, 600)),
    ("sweet-potatoes", "Sweet Potatoes", "tuber", 120, False, (20, 27), (15, 32), (400, 700)),
    ("cassava", "Cassava", "tuber", 270, False, (22, 30), (16, 35), (700, 1200)),
    ("yams", "Yams", "tuber", 240, False, (22, 30), (18, 34), (900, 1500)),
    # Vegetables
    ("tomatoes", "Tomatoes", "vegetable", 90, False, (18, 26), (12, 32), (400, 600)),
    ("kale", "Kale", "vegetable", 60, False, (15, 22), (8, 28), (250, 400)),
    ("cabbage", "Cabbage", "vegetable", 90, False, (15, 21), (8, 26), (300, 500)),
    ("onions", "Onions", "vegetable", 110, False, (15, 24), (10, 30), (300, 500)),
    ("spinach", "Spinach", "vegetable", 45, False, (15, 22), (8, 28), (200, 350)),
    ("carrots", "Carrots", "vegetable", 90, False, (15, 22), (8, 28), (300, 450)),
    ("okra", "Okra", "vegetable", 60, False, (22, 30), (16, 36), (300, 500)),
    ("eggplant", "Eggplant", "vegetable", 90, False, (21, 28), (15, 32), (350, 600)),
    ("peppers", "Peppers", "vegetable", 80, False, (20, 27), (14, 32), (350, 600)),
    # Fruit (perennial)
    ("bananas", "Bananas", "fruit", 330, True, (20, 28), (15, 34), (1000, 1800)),
    ("avocado", "Avocado", "fruit", 365, True, (18, 26), (10, 32), (1000, 1800)),
    ("mango", "Mango", "fruit", 365, True, (24, 30), (18, 38), (600, 1200)),
    ("pineapple", "Pineapple", "fruit", 365, True, (22, 30), (16, 34), (800, 1400)),
    ("pawpaw", "Pawpaw", "fruit", 270, True, (22, 30), (16, 34), (1000, 1800)),
    ("citrus", "Citrus", "fruit", 365, True, (20, 28), (13, 35), (800, 1500)),
    # Cash crops and oilseeds
    ("tea", "Tea", "cash_crop", 365, True, (16, 23), (10, 28), (1200, 2000)),
    ("coffee", "Coffee", "cash_crop", 365, True, (15, 24), (10, 28), (1000, 1800)),
    ("sugarcane", "Sugarcane", "cash_crop", 365, True, (20, 30), (15, 35), (1100, 1800)),
    ("cotton", "Cotton", "cash_crop", 160, False, (22, 30), (17, 36), (500, 800)),
    ("sunflower", "Sunflower", "oilseed", 100, False, (18, 27), (12, 33), (400, 650)),
    ("sesame", "Sesame", "oilseed", 90, False, (24, 30), (18, 36), (300, 500)),
    ("pyrethrum", "Pyrethrum", "cash_crop", 270, True, (12, 20), (6, 25), (800, 1200)),
    ("sisal", "Sisal", "cash_crop", 365, True, (22, 30), (16, 36), (600, 1200)),
    ("cashew", "Cashew", "cash_crop", 365, True, (24, 32), (18, 38), (800, 1500)),
]

CATALOG: Dict[str, dict] = {
    r[0]: {
        "id": r[0],
        "name": r[1],
        "cat": r[2],
        "days": r[3],
        "perennial": r[4],
        "ideal_t": r[5],
        "limit_t": r[6],
        "rain": r[7],
    }
    for r in _ROWS
}

_BY_NAME = {c["name"].casefold(): c["id"] for c in CATALOG.values()}

# A crop is "fast" when it is ready in 75 days or less.
FAST_DAYS = 75

# Plain-language notes shown with companion suggestions.
# main -> companion -> (note, latest age of the main crop, in days,
#                      at which the companion can still go in)
COMPANIONS: Dict[str, Dict[str, tuple]] = {
    "maize": {
        "beans": ("Beans fix nitrogen and shade the soil between maize rows", 28),
        "cowpeas": ("Cowpeas cover the ground and add nitrogen", 28),
        "groundnuts": ("Groundnuts add nitrogen and need little extra space", 21),
        "green-grams": ("Green grams are quick and fill the gaps between rows", 28),
    },
    "sorghum": {
        "cowpeas": ("Cowpeas tolerate the shade and fix nitrogen", 28),
        "green-grams": ("Green grams mature before sorghum closes the canopy", 21),
    },
    "finger-millet": {
        "beans": ("Beans fix nitrogen for the millet", 21),
        "cowpeas": ("Cowpeas fix nitrogen for the millet", 21),
    },
    "bananas": {
        "beans": ("Beans give income while bananas establish", 9999),
        "cowpeas": ("Cowpeas cover the ground under young bananas", 9999),
        "kale": ("Kale grows well in the light shade of bananas", 9999),
        "spinach": ("Spinach is quick and tolerates banana shade", 9999),
    },
    "coffee": {
        "beans": ("Beans fix nitrogen and give income between young coffee", 9999),
        "bananas": ("Bananas give shade and mulch for coffee", 9999),
    },
    "tea": {
        "beans": ("Beans fix nitrogen between young tea rows", 365),
    },
    "cassava": {
        "cowpeas": ("Cowpeas finish long before cassava closes the canopy", 60),
        "groundnuts": ("Groundnuts fit in the early cassava gaps", 45),
        "green-grams": ("Green grams are quick and cover bare soil", 45),
    },
    "sweet-potatoes": {
        "beans": ("Beans give nitrogen and fast cover", 21),
    },
    "irish-potatoes": {
        "beans": ("Beans repel some potato pests and add nitrogen", 21),
        "cabbage": ("Cabbage uses the space between potato ridges", 21),
    },
    "tomatoes": {
        "onions": ("Onions help keep some tomato pests away", 28),
        "kale": ("Kale makes use of the space between tomato rows", 28),
    },
    "cabbage": {
        "onions": ("Onions confuse cabbage pests", 35),
        "carrots": ("Carrots use different soil depth to cabbage", 35),
    },
    "kale": {
        "onions": ("Onions confuse kale pests", 28),
        "carrots": ("Carrots use different soil depth to kale", 28),
    },
    "carrots": {
        "onions": ("Onions help against carrot fly", 28),
    },
    "sugarcane": {
        "beans": ("Beans fix nitrogen between young cane rows", 90),
        "soybeans": ("Soybeans fix nitrogen between young cane rows", 90),
    },
    "sunflower": {
        "cowpeas": ("Cowpeas fix nitrogen beside sunflower", 21),
    },
}

# Pairs to keep apart (pest, disease or competition).
AVOID: Dict[str, List[str]] = {
    "tomatoes": ["irish-potatoes", "maize", "cabbage"],
    "irish-potatoes": ["tomatoes", "sunflower"],
    "beans": ["onions"],
    "onions": ["beans", "pigeon-peas"],
    "maize": ["tomatoes"],
    "cabbage": ["tomatoes"],
}

# What to grow after a crop family has been harvested.
ROTATION = {
    "cereal": ["beans", "green-grams", "cowpeas", "groundnuts", "soybeans"],
    "legume": ["maize", "sorghum", "kale", "cabbage", "irish-potatoes"],
    "tuber": ["beans", "cowpeas", "maize", "green-grams"],
    "vegetable": ["beans", "cowpeas", "maize", "green-grams"],
    "oilseed": ["beans", "maize", "sorghum"],
    "cash_crop": ["beans", "maize", "cowpeas"],
    "fruit": ["beans", "maize"],
}


def crop_id(value: str) -> Optional[str]:
    """Match a stored crop name (any case) to a catalog id."""
    if not value:
        return None
    text = value.strip().casefold()
    if text in CATALOG:
        return text
    return _BY_NAME.get(text)


def catalog_list() -> List[dict]:
    """Small list for the frontend crop picker."""
    return [
        {
            "id": c["id"],
            "name": c["name"],
            "cat": c["cat"],
            "days": c["days"],
            "perennial": c["perennial"],
        }
        for c in CATALOG.values()
    ]
