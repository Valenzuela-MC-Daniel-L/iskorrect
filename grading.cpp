// IskoRrect grading logic (CvSU grading system)
// Native test : g++ -std=c++17 grading.cpp -o grading && ./grading
// WebAssembly : emcc grading.cpp -O2 -o grading.js -sEXPORTED_FUNCTIONS=_isko_grade_from_percent,_isko_weighted_percent,_isko_combine,_isko_gwa -sMODULARIZE
#include <cmath>
#include <algorithm>
#include "httplib.h"
#include <iostream>
#include <string>
#include <cstdlib>
#include <vector>
#include <sstream>

extern "C" {

// Grade Equivalency Table -> grade point
double isko_grade_from_percent(double p) {
    p = std::round(p * 100.0) / 100.0;
    static const double mins[]   = {97.6, 93.4, 90.1, 86.7, 83.4, 80.1, 76.7, 73.4, 70.0, 50.0};
    static const double grades[] = {1.00, 1.25, 1.50, 1.75, 2.00, 2.25, 2.50, 2.75, 3.00, 4.00};
    for (int i = 0; i < 10; i++) if (p >= mins[i]) return grades[i];
    return 5.00;
}

// Weighted percentage of components. Blank components (total <= 0) are skipped
// and the remaining weights are re-normalised. Returns -1 if nothing was entered.
double isko_weighted_percent(const double* score, const double* total, const double* weight, int n) {
    double sum = 0, wsum = 0;
    for (int i = 0; i < n; i++) {
        if (total[i] <= 0 || score[i] < 0) continue;
        double pct = std::min(score[i] / total[i], 1.0) * 100.0;
        sum += pct * weight[i];
        wsum += weight[i];
    }
    return wsum > 0 ? sum / wsum : -1.0;
}

// Combine lecture and laboratory percentages by their units (-1 = not entered)
double isko_combine(double lecPct, double labPct, double lecUnits, double labUnits) {
    if (lecPct < 0) return labPct;
    if (labPct < 0) return lecPct;
    return (lecPct * lecUnits + labPct * labUnits) / (lecUnits + labUnits);
}

// General Weighted Average = sum(grade * units) / sum(units)
double isko_gwa(const double* grade, const double* units, int n) {
    double q = 0, u = 0;
    for (int i = 0; i < n; i++) { q += grade[i] * units[i]; u += units[i]; }
    return u > 0 ? q / u : -1.0;
}

} // extern "C"

std::vector<double> list(const std::string& s) {
    std::vector<double> v;
    std::stringstream ss(s);
    std::string item;
    while (std::getline(ss, item, ',')) v.push_back(std::atof(item.c_str()));
    return v;
}

int main() {
    httplib::Server svr;
	svr.set_default_headers({{"Cache-Control", "no-cache"}});
    svr.set_mount_point("/", ".");

    svr.Get("/grade", [](const httplib::Request& req, httplib::Response& res) {
        double p = std::stod(req.get_param_value("percent"));
        res.set_content(std::to_string(isko_grade_from_percent(p)), "text/plain");
        });

    svr.Get("/weighted-percent", [](const httplib::Request& req, httplib::Response& res) {
        auto s = list(req.get_param_value("score"));
        auto t = list(req.get_param_value("total"));
        auto w = list(req.get_param_value("weight"));
        int n = (int)std::min({ s.size(), t.size(), w.size() });
        res.set_content(std::to_string(isko_weighted_percent(s.data(), t.data(), w.data(), n)), "text/plain");
        });

    svr.Get("/combine", [](const httplib::Request& req, httplib::Response& res) {
        double lec = std::atof(req.get_param_value("lec").c_str());
        double lab = std::atof(req.get_param_value("lab").c_str());
        double lu = std::atof(req.get_param_value("lu").c_str());
        double bu = std::atof(req.get_param_value("bu").c_str());
        res.set_content(std::to_string(isko_combine(lec, lab, lu, bu)), "text/plain");
        });

    svr.Get("/gwa", [](const httplib::Request& req, httplib::Response& res) {
        auto g = list(req.get_param_value("grade"));
        auto u = list(req.get_param_value("units"));
        int n = (int)std::min(g.size(), u.size());
        res.set_content(std::to_string(isko_gwa(g.data(), u.data(), n)), "text/plain");
        });

    const char* port = std::getenv("PORT");
	svr.listen("0.0.0.0", port ? std::atoi(port) : 8080);
}
