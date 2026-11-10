import gzip
import json
import runpy
import tempfile
import unittest
from pathlib import Path

module = runpy.run_path(str(Path(__file__).with_name('dojirapp-traffic.py')))
traffic, log_entries, DAY = (module[key] for key in ('traffic', 'log_entries', 'DAY'))
NOW = 1770000000


def entry(seconds_ago, uri='/', ip='192.0.2.17', **request):
    return {
        'ts': NOW - seconds_ago,
        'status': 200,
        'resp_headers': {'Content-Type': ['text/html; charset=utf-8']},
        'request': {
            'host': 'dojirapp.cl', 'method': 'GET', 'uri': uri, 'client_ip': ip,
            'headers': {'User-Agent': ['Mozilla/5.0 Test browser'], 'Accept': ['text/html'], 'Sec-Fetch-Mode': ['navigate']},
            **request,
        },
    }


class TrafficTest(unittest.TestCase):
    def test_groups_visits_and_excludes_activity_outside_public_navigation(self):
        bot = entry(700, '/planes')
        bot['request']['headers']['User-Agent'] = ['Mozilla/5.0 Googlebot']
        prefetch = entry(600, '/planes')
        prefetch['request']['headers']['Sec-Purpose'] = ['prefetch']
        cached = entry(500, '/e/escuela-privada')
        cached.update(status=304, resp_headers={})
        failed = entry(490)
        failed['status'] = 503
        rows = [
            entry(20 * DAY, '/instalar'), entry(7 * DAY + 60),
            entry(7 * DAY - 60, '/planes?token=private'), entry(3000, '/planes'),
            entry(2940, '/ayuda/un-articulo'), entry(1000),
            bot, prefetch, cached, failed,
            entry(400, '/planes', host='mantenedor.dojirapp.cl'),
            entry(300, '/api/health'), entry(100, '/dojos/privado/alumnos'),
        ]
        result = traffic(rows, NOW)
        short, long = result['periods']['7'], result['periods']['30']
        self.assertEqual((short['visits'], short['pageViews']), (2, 5))
        self.assertEqual((long['visits'], long['pageViews']), (4, 7))
        self.assertEqual(short['pages'][0], {'name': 'Planes', 'views': 2})
        self.assertIn({'name': 'Páginas de escuelas', 'views': 1}, short['pages'])
        self.assertNotRegex(json.dumps(result), 'private|escuela-privada|192\\.0\\.2')

    def test_reads_rotated_and_active_logs_and_reports_missing_input(self):
        with tempfile.TemporaryDirectory() as path:
            path = Path(path)
            with gzip.open(path / 'access-1.log.gz', 'wt') as rotated:
                rotated.write(json.dumps(entry(600)) + '\n')
            (path / 'access.log').write_text(json.dumps(entry(200, '/planes')) + '\ninvalid\n')
            result = traffic(log_entries(path, NOW - DAY), NOW)
            self.assertEqual((result['periods']['7']['visits'], result['periods']['7']['pageViews']), (1, 2))
        with self.assertRaises(ValueError):
            traffic([], NOW)


if __name__ == '__main__':
    unittest.main()
