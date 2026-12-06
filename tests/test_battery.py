import battery


def test_parse():
    assert battery.parse("") == []
    assert battery.parse('{"name":"Fones","pct":80}') == [{"name": "Fones", "pct": 80}]
    assert battery.parse('[{"name":"A","pct":1},{"name":"B","pct":2}]') == [{"name": "A", "pct": 1}, {"name": "B", "pct": 2}]
