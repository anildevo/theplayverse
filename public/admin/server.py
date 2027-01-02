#!/usr/bin/env python3
"""
Simple HTTP server for Playverse Admin PWA
Serves the PWA with proper headers for service worker and PWA support
"""

import http.server
import socketserver
import os
import sys
from pathlib import Path

# Change to the admin-pwa directory
os.chdir(Path(__file__).parent)

class PWARequestHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # Add security headers
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'SAMEORIGIN')
        self.send_header('X-XSS-Protection', '1; mode=block')
        self.send_header('Referrer-Policy', 'strict-origin-when-cross-origin')

        # PWA headers
        self.send_header('Service-Worker-Allowed', '/')

        # Cache control for service worker
        if self.path.endswith('sw.js') or self.path.endswith('manifest.json'):
            self.send_header('Cache-Control', 'no-cache, must-revalidate')
        elif self.path.endswith('.png') or self.path.endswith('.svg') or self.path.endswith('.ico'):
            self.send_header('Cache-Control', 'public, max-age=31536000, immutable')
        elif self.path.endswith('.css') or self.path.endswith('.js'):
            self.send_header('Cache-Control', 'public, max-age=31536000, immutable')

        super().end_headers()

    def guess_type(self, path):
        # Ensure proper MIME types
        mimetype = super().guess_type(path)
        if path.endswith('.webmanifest'):
            return 'application/manifest+json'
        if path.endswith('.svg'):
            return 'image/svg+xml'
        return mimetype

def run_server(port=8080):
    """Run the HTTP server"""
    with socketserver.TCPServer(("", port), PWARequestHandler) as httpd:
        print(f"Playverse Admin PWA Server")
        print(f"Serving at: http://localhost:{port}")
        print(f"PWA Install: http://localhost:{port}/")
        print(f"Press Ctrl+C to stop")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped")

if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    run_server(port)
