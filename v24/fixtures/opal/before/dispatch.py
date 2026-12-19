import depots as _network


def _assign(postcode, hour):
    district = postcode.split()[0].upper()
    return _network.sorting_bay(district, late=hour >= 18)


def _collection(parcel):
    time = parcel["pickup"]
    hour = int(time.split(":")[0])
    return _assign(parcel["postcode"], hour)
