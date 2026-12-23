using System.Diagnostics;
using System.Text.RegularExpressions;
using LodgingOps.Application.Mapping;

namespace LodgingOps.Tests;

public class HtmlTextTests
{
    [Theory]
    [InlineData("<p>hi</p>", true)]
    [InlineData("a <b>bold</b> word", true)]
    [InlineData("1 < 2 and 3 > 2", false)]   // not markup
    [InlineData("plain text", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Recognizes_markup(string? value, bool expected) => Assert.Equal(expected, HtmlText.LooksLikeHtml(value));

    [Fact]
    public void Blocks_become_lines_cells_become_tabs_and_entities_are_decoded()
    {
        var text = HtmlText.ToPlainText("<div>Rooms:</div><table><tr><td>6/1/2026</td><td>7/1/2026</td></tr></table><p>Tom &amp; Jerry&nbsp;Inn</p>");

        Assert.Equal("Rooms:\n6/1/2026\t7/1/2026\t\nTom & Jerry Inn\n", text);
    }

    [Fact]
    public void Style_and_script_blocks_are_dropped_entirely()
    {
        Assert.Equal("Hello", HtmlText.ToPlainText("<style>p{color:red}</style><script>alert(1)</script>Hello").Trim());
    }

    [Fact]
    public void Rich_text_becomes_trimmed_plain_text_and_plain_text_is_left_alone()
    {
        Assert.Equal("One\nTwo", HtmlText.FromRichText("<p>One</p><p>Two</p>"));
        Assert.Equal("a &amp; b", HtmlText.FromRichText("  a &amp; b  ")); // not HTML, so no entity decoding
        Assert.Equal("", HtmlText.FromRichText(null));
    }

    [Fact]
    public void Hostile_input_either_finishes_quickly_or_times_out_but_never_hangs()
    {
        // Thousands of unclosed <script> tags make a lazy ".*?" rescan the rest of the input from every one of them.
        var hostile = string.Concat(Enumerable.Repeat("<script>", 60_000));
        var clock = Stopwatch.StartNew();

        try { HtmlText.ToPlainText(hostile); }
        catch (RegexMatchTimeoutException) { /* the timeout is the protection */ }

        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(15), $"took {clock.Elapsed}");
    }

    [Fact]
    public void Input_beyond_the_cap_is_cut_off()
    {
        var text = HtmlText.ToPlainText("<p>" + new string('a', HtmlText.MaxLength * 2) + "</p>");

        Assert.True(text.Length <= HtmlText.MaxLength);
    }
}
