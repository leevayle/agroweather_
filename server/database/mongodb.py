import certifi

from pymongo import MongoClient

from server.config import (
    MONGODB_DATABASE,
    MONGODB_DIRECT_HOSTS,
    MONGODB_URI,
    validate_required_configuration,
)


# ============================================================
# CONFIGURATION VALIDATION
# ============================================================

validate_required_configuration()


# ============================================================
# MONGODB CLIENT
# ============================================================

mongo_uri = MONGODB_URI

if MONGODB_DIRECT_HOSTS:
    srv_prefix = "mongodb+srv://"
    if mongo_uri and mongo_uri.startswith(srv_prefix):
        credentials_and_suffix = mongo_uri[len(srv_prefix):]
        credentials, separator, suffix = credentials_and_suffix.partition("@")
        if separator:
            _, _, query = suffix.partition("/")
            hosts = ",".join(
                host.strip()
                for host in MONGODB_DIRECT_HOSTS.split(",")
                if host.strip()
            )
            mongo_uri = f"mongodb://{credentials}@{hosts}/"
            if query:
                options = [
                    option
                    for option in query.split("&")
                    if option
                    and not option.lower().startswith("appname=")
                ]
                if options:
                    mongo_uri += f"?{'&'.join(options)}"

client = MongoClient(
    mongo_uri,
    tls=True,
    tlsCAFile=certifi.where(),
    serverSelectionTimeoutMS=10000,
    connectTimeoutMS=10000,
    socketTimeoutMS=20000,
)


# ============================================================
# DATABASE
# ============================================================

db = client[MONGODB_DATABASE]


# ============================================================
# COLLECTIONS
# ============================================================

users_collection = db["users"]

stations_collection = db["stations"]

weather_collection = db["weather_readings"]

forecasts_collection = db["forecasts"]

crops_collection = db["crops"]

user_crops_collection = db["user_crops"]

calendar_collection = db["calendar_tasks"]

notifications_collection = db["notifications"]

plantings_collection = db["plantings"]

contact_messages_collection = db["contact_messages"]

admin_audit_collection = db["admin_audit"]


# ============================================================
# CONNECTION TEST
# ============================================================

def test_connection():
    """
    Test the MongoDB connection.

    Returns the MongoDB ping response if successful.
    Raises an exception if MongoDB cannot be reached.
    """

    return client.admin.command("ping")