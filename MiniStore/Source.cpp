
#include "httplib.h"

#include <cstdlib>
#include <iostream>
#include <string>

using namespace std;

int getServerPort()
{
    const char* value = getenv("PORT");

    if (value == nullptr)
        return 8080;

    try {
        return stoi(value);
    }
    catch (...) {
        return 8080;
    }
}

int main()
{
    httplib::Server server;

    server.Get("/health", [](const httplib::Request&, httplib::Response& res) {
        res.set_content(
            R"({"status":"ok","service":"ministore"})",
            "application/json"
        );
    });

    server.Get("/healthz", [](const httplib::Request&, httplib::Response& res) {
        res.set_content("OK", "text/plain");
    });

    server.Get("/", [](const httplib::Request&, httplib::Response& res) {
        res.set_file_content("index.htm", "text/html");
    });

    server.Get("/style.css", [](const httplib::Request&, httplib::Response& res) {
        res.set_file_content("Style.css", "text/css");
    });

    server.Get("/script.js", [](const httplib::Request&, httplib::Response& res) {
        res.set_file_content("script.js", "application/javascript");
    });

    const int port = getServerPort();

    cout << "MiniStore running on port " << port << endl;

    if (!server.listen("0.0.0.0", port)) {
        cerr << "Failed to start server" << endl;
        return 1;
    }

    return 0;
}
