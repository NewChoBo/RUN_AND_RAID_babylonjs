#pragma once

#include <charconv>
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

/**
 * The little JSON the bridge needs: a tree reader and a writer, with no exceptions, no locale and
 * no engine types, so the same code runs in the Unreal plugin and in the conformance harness.
 * StageContractJson.h reads and writes the contract structs with it.
 */
namespace RaidStage::Json
{
enum class Kind : std::uint8_t
{
    Null,
    Boolean,
    Number,
    String,
    Array,
    Object,
};

class Value
{
public:
    Kind Type = Kind::Null;
    bool Flag = false;
    double Amount = 0;
    std::string Text;
    /** The items of an array, or the values of an object in the order of `Keys`. */
    std::vector<Value> Items;
    std::vector<std::string> Keys;

    bool IsObject() const { return Type == Kind::Object; }

    /** The value of an object's key, or null when the object has none. */
    const Value* Find(const char* key) const
    {
        if (Type != Kind::Object) return nullptr;
        for (std::size_t index = 0; index < Keys.size(); ++index)
            if (Keys[index] == key) return &Items[index];
        return nullptr;
    }
};

namespace Detail
{
inline void AppendUtf8(std::string& out, std::uint32_t code)
{
    if (code < 0x80)
        out += static_cast<char>(code);
    else if (code < 0x800)
    {
        out += static_cast<char>(0xC0 | (code >> 6));
        out += static_cast<char>(0x80 | (code & 0x3F));
    }
    else if (code < 0x10000)
    {
        out += static_cast<char>(0xE0 | (code >> 12));
        out += static_cast<char>(0x80 | ((code >> 6) & 0x3F));
        out += static_cast<char>(0x80 | (code & 0x3F));
    }
    else
    {
        out += static_cast<char>(0xF0 | (code >> 18));
        out += static_cast<char>(0x80 | ((code >> 12) & 0x3F));
        out += static_cast<char>(0x80 | ((code >> 6) & 0x3F));
        out += static_cast<char>(0x80 | (code & 0x3F));
    }
}

class Reader
{
public:
    Reader(const std::string& text, std::string& error)
        : At(text.data()), Start(text.data()), End(text.data() + text.size()), Error(error)
    {
    }

    bool Document(Value& out)
    {
        if (!Read(out, 0)) return false;
        Space();
        return At == End || Fail("text after the JSON value");
    }

private:
    /** Deeper than any message of the contract, shallow enough for any stack. */
    static constexpr int MaxDepth = 64;

    const char* At;
    const char* Start;
    const char* End;
    std::string& Error;

    bool Fail(const char* reason)
    {
        Error = std::string(reason) + " at byte " + std::to_string(At - Start);
        return false;
    }

    void Space()
    {
        while (At < End && (*At == ' ' || *At == '\t' || *At == '\n' || *At == '\r')) ++At;
    }

    bool Word(const char* word)
    {
        const char* from = At;
        for (; *word; ++word, ++At)
            if (At >= End || *At != *word)
            {
                At = from;
                return Fail("an unknown word");
            }
        return true;
    }

    bool Read(Value& out, int depth)
    {
        if (depth > MaxDepth) return Fail("JSON nested too deeply");
        Space();
        if (At >= End) return Fail("the end of the text where a value was expected");
        switch (*At)
        {
        case '{': return ReadObject(out, depth);
        case '[': return ReadArray(out, depth);
        case '"':
            out.Type = Kind::String;
            return ReadString(out.Text);
        case 't':
            out.Type = Kind::Boolean;
            out.Flag = true;
            return Word("true");
        case 'f':
            out.Type = Kind::Boolean;
            out.Flag = false;
            return Word("false");
        case 'n':
            out.Type = Kind::Null;
            return Word("null");
        default:
            out.Type = Kind::Number;
            return ReadNumber(out.Amount);
        }
    }

    bool ReadObject(Value& out, int depth)
    {
        out.Type = Kind::Object;
        ++At;
        Space();
        if (At < End && *At == '}')
        {
            ++At;
            return true;
        }
        for (;;)
        {
            Space();
            if (At >= End || *At != '"') return Fail("an object key that is not a string");
            out.Keys.emplace_back();
            if (!ReadString(out.Keys.back())) return false;
            Space();
            if (At >= End || *At != ':') return Fail("a key without a colon");
            ++At;
            out.Items.emplace_back();
            if (!Read(out.Items.back(), depth + 1)) return false;
            Space();
            if (At < End && *At == ',')
            {
                ++At;
                continue;
            }
            if (At < End && *At == '}')
            {
                ++At;
                return true;
            }
            return Fail("an object that does not close");
        }
    }

    bool ReadArray(Value& out, int depth)
    {
        out.Type = Kind::Array;
        ++At;
        Space();
        if (At < End && *At == ']')
        {
            ++At;
            return true;
        }
        for (;;)
        {
            out.Items.emplace_back();
            if (!Read(out.Items.back(), depth + 1)) return false;
            Space();
            if (At < End && *At == ',')
            {
                ++At;
                continue;
            }
            if (At < End && *At == ']')
            {
                ++At;
                return true;
            }
            return Fail("an array that does not close");
        }
    }

    bool Hex4(std::uint32_t& code)
    {
        if (End - At < 4) return Fail("a short \\u escape");
        code = 0;
        for (int digit = 0; digit < 4; ++digit, ++At)
        {
            const char c = *At;
            code <<= 4;
            if (c >= '0' && c <= '9') code |= static_cast<std::uint32_t>(c - '0');
            else if (c >= 'a' && c <= 'f') code |= static_cast<std::uint32_t>(c - 'a' + 10);
            else if (c >= 'A' && c <= 'F') code |= static_cast<std::uint32_t>(c - 'A' + 10);
            else return Fail("a \\u escape that is not hexadecimal");
        }
        return true;
    }

    bool ReadString(std::string& out)
    {
        ++At;
        out.clear();
        while (At < End)
        {
            const char c = *At++;
            if (c == '"') return true;
            if (static_cast<unsigned char>(c) < 0x20) return Fail("a control character in a string");
            if (c != '\\')
            {
                out += c;
                continue;
            }
            if (At >= End) break;
            switch (*At++)
            {
            case '"': out += '"'; break;
            case '\\': out += '\\'; break;
            case '/': out += '/'; break;
            case 'b': out += '\b'; break;
            case 'f': out += '\f'; break;
            case 'n': out += '\n'; break;
            case 'r': out += '\r'; break;
            case 't': out += '\t'; break;
            case 'u':
            {
                std::uint32_t code = 0;
                if (!Hex4(code)) return false;
                // A high surrogate and the low one after it are one character.
                if (code >= 0xD800 && code < 0xDC00 && End - At >= 6 && At[0] == '\\' && At[1] == 'u')
                {
                    const char* back = At;
                    At += 2;
                    std::uint32_t low = 0;
                    if (!Hex4(low)) return false;
                    if (low >= 0xDC00 && low < 0xE000) code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
                    else At = back;
                }
                AppendUtf8(out, code);
                break;
            }
            default: return Fail("an unknown escape");
            }
        }
        return Fail("a string that does not close");
    }

    /** A JSON number, read without the C library so no locale changes its decimal point. */
    bool ReadNumber(double& out)
    {
        const bool negative = At < End && *At == '-';
        if (negative) ++At;
        if (At >= End || *At < '0' || *At > '9') return Fail("an unexpected character");
        std::uint64_t mantissa = 0;
        int digits = 0;
        int exponent = 0;
        const auto Digit = [&](int value, bool fraction) {
            if (digits < 19)
            {
                mantissa = mantissa * 10 + static_cast<std::uint64_t>(value);
                if (mantissa != 0) ++digits;
                if (fraction) --exponent;
            }
            else if (!fraction)
                ++exponent;
        };
        while (At < End && *At >= '0' && *At <= '9') Digit(*At++ - '0', false);
        if (At < End && *At == '.')
        {
            ++At;
            if (At >= End || *At < '0' || *At > '9') return Fail("a number without digits after its point");
            while (At < End && *At >= '0' && *At <= '9') Digit(*At++ - '0', true);
        }
        if (At < End && (*At == 'e' || *At == 'E'))
        {
            ++At;
            bool down = false;
            if (At < End && (*At == '+' || *At == '-')) down = *At++ == '-';
            if (At >= End || *At < '0' || *At > '9') return Fail("a number without digits in its exponent");
            int power = 0;
            while (At < End && *At >= '0' && *At <= '9')
            {
                if (power < 10000) power = power * 10 + (*At - '0');
                ++At;
            }
            exponent += down ? -power : power;
        }
        double value = static_cast<double>(mantissa);
        if (mantissa != 0 && exponent != 0)
        {
            if (exponent < -340) value = 0;
            else if (exponent > 310) value = HUGE_VAL;
            // Dividing by a power of ten that a double holds exactly rounds once.
            else if (exponent < 0 && exponent >= -22) value /= std::pow(10.0, -exponent);
            else value *= std::pow(10.0, exponent);
        }
        out = negative ? -value : value;
        return true;
    }
};
} // namespace Detail

/** Read JSON text into a tree. False, with a reason in `error`, when the text is not JSON. */
inline bool Parse(const std::string& text, Value& out, std::string& error)
{
    out = Value();
    error.clear();
    Detail::Reader reader(text, error);
    return reader.Document(out);
}

/** Writes JSON text. Floats take the shortest digits that read back as the same float. */
class Writer
{
public:
    void BeginObject()
    {
        Separate();
        Out += '{';
        Fresh.push_back(true);
    }

    void EndObject()
    {
        Out += '}';
        Fresh.pop_back();
    }

    void BeginArray()
    {
        Separate();
        Out += '[';
        Fresh.push_back(true);
    }

    void EndArray()
    {
        Out += ']';
        Fresh.pop_back();
    }

    void Key(const char* key)
    {
        Separate();
        Quote(key);
        Out += ':';
        AfterKey = true;
    }

    void Float(float value)
    {
        Separate();
        // JSON has no infinities or NaN; JSON.stringify writes them as null.
        if (!std::isfinite(value))
        {
            Out += "null";
            return;
        }
        char buffer[48];
        const auto result = std::to_chars(buffer, buffer + sizeof buffer, value);
        Out.append(buffer, result.ptr);
    }

    void Integer(std::int64_t value)
    {
        Separate();
        char buffer[24];
        const auto result = std::to_chars(buffer, buffer + sizeof buffer, value);
        Out.append(buffer, result.ptr);
    }

    void Boolean(bool value)
    {
        Separate();
        Out += value ? "true" : "false";
    }

    void String(const std::string& value)
    {
        Separate();
        Quote(value);
    }

    /** JSON text already written elsewhere, such as a message inside an envelope. */
    void Raw(const std::string& json)
    {
        Separate();
        Out += json;
    }

    std::string Take()
    {
        Fresh.clear();
        AfterKey = false;
        std::string text;
        text.swap(Out);
        return text;
    }

private:
    std::string Out;
    /** Whether each open object or array has no item yet. */
    std::vector<bool> Fresh;
    bool AfterKey = false;

    void Separate()
    {
        if (AfterKey)
        {
            AfterKey = false;
            return;
        }
        if (Fresh.empty()) return;
        if (Fresh.back()) Fresh.back() = false;
        else Out += ',';
    }

    void Quote(const std::string& text)
    {
        static const char* const hex = "0123456789abcdef";
        Out += '"';
        for (const char c : text)
        {
            const auto byte = static_cast<unsigned char>(c);
            if (c == '"') Out += "\\\"";
            else if (c == '\\') Out += "\\\\";
            else if (c == '\n') Out += "\\n";
            else if (c == '\r') Out += "\\r";
            else if (c == '\t') Out += "\\t";
            else if (byte < 0x20)
            {
                Out += "\\u00";
                Out += hex[byte >> 4];
                Out += hex[byte & 15];
            }
            else Out += c;
        }
        Out += '"';
    }
};

// Values of the contract's primitive types. StageContractJson.h adds one pair per struct.

inline void ReadValue(const Value& value, float& out)
{
    if (value.Type == Kind::Number) out = static_cast<float>(value.Amount);
}

inline void ReadValue(const Value& value, std::int32_t& out)
{
    if (value.Type != Kind::Number) return;
    const double whole = std::round(value.Amount);
    out = whole <= -2147483648.0 ? INT32_MIN : whole >= 2147483647.0 ? INT32_MAX : static_cast<std::int32_t>(whole);
}

inline void ReadValue(const Value& value, bool& out)
{
    if (value.Type == Kind::Boolean) out = value.Flag;
}

inline void ReadValue(const Value& value, std::string& out)
{
    if (value.Type == Kind::String) out = value.Text;
}

template <typename T>
void ReadValue(const Value& value, std::vector<T>& out)
{
    if (value.Type != Kind::Array) return;
    out.clear();
    out.resize(value.Items.size());
    for (std::size_t index = 0; index < out.size(); ++index) ReadValue(value.Items[index], out[index]);
}

/** Read an object's key into `out`. A key the object lacks leaves `out` as it was. */
template <typename T>
void ReadField(const Value& value, const char* key, T& out)
{
    if (const Value* field = value.Find(key)) ReadValue(*field, out);
}

inline void WriteValue(Writer& writer, const float& value) { writer.Float(value); }
inline void WriteValue(Writer& writer, const std::int32_t& value) { writer.Integer(value); }
inline void WriteValue(Writer& writer, const bool& value) { writer.Boolean(value); }
inline void WriteValue(Writer& writer, const std::string& value) { writer.String(value); }

template <typename T>
void WriteValue(Writer& writer, const std::vector<T>& values)
{
    writer.BeginArray();
    for (const T& value : values) WriteValue(writer, value);
    writer.EndArray();
}

template <typename T>
void WriteField(Writer& writer, const char* key, const T& value)
{
    writer.Key(key);
    WriteValue(writer, value);
}
} // namespace RaidStage::Json
